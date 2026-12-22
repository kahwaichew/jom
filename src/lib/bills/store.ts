import type { SupabaseClient } from "@supabase/supabase-js";
import { GROUPS_NOT_SET_UP, type Member } from "@/lib/groups/types";
import { notReady } from "./balances";
import { BILL_MESSAGES, type Bill, BillError, type BillErrorCode, type Category, type Expense, type ExpenseInput, MAX_GUESTS, type Person } from "./types";

export const BILL_NOT_SET_UP = GROUPS_NOT_SET_UP.replace("Trip groups are", "Split bill is").replace("20261222000000_groups.sql", "20261226000000_split_bill.sql, then 20261227000000_bill_ready_and_percent.sql,");

/** The trip's shared bill (migration 20261226, ADR 0028). Writes go through database functions. */
export interface BillStore {
  /** Null when the migration has not been run yet. */
  get(tripId: string): Promise<Bill | null>;
  save(tripId: string, expense: ExpenseInput, userId: string): Promise<void>;
  remove(tripId: string, expenseId: string, userId: string): Promise<void>;
  /** factor: 1 unit of `from` in `to`. */
  setCurrency(tripId: string, from: string, to: string, factor: number, userId: string): Promise<void>;
  addGuest(tripId: string, name: string, userId: string): Promise<string>;
  removeGuest(tripId: string, personId: string, userId: string): Promise<void>;
  /** Says someone has added everything they paid. Yourself, or anyone when you own the trip. */
  setReady(tripId: string, personId: string, ready: boolean, userId: string): Promise<void>;
}

const newestFirst = (a: Expense, b: Expense) => b.spentOn.localeCompare(a.spentOn) || b.createdAt.localeCompare(a.createdAt);

/** Demo mode: bills in memory, with the same rules as the database functions. */
export class MemoryBillStore implements BillStore {
  private bills = new Map<string, { currency: string | null; people: Person[]; expenses: Expense[] }>();
  constructor(private readonly membersOf: (tripId: string) => Promise<Pick<Member, "userId" | "name" | "role">[]>) {}

  /** Demo stand-in for the triggers on trip_members: keeps people in step with who is in the trip. */
  private async load(tripId: string) {
    const members = await this.membersOf(tripId);
    let bill = this.bills.get(tripId);
    if (!bill) this.bills.set(tripId, (bill = { currency: null, people: [], expenses: [] }));
    for (const m of members) {
      const known = bill.people.find((p) => p.userId === m.userId);
      if (known) Object.assign(known, { name: m.name, removed: false, ready: known.ready && !known.removed });
      else bill.people.push({ id: crypto.randomUUID(), userId: m.userId, name: m.name, guest: false, removed: false, ready: false });
    }
    for (const p of bill.people) if (p.userId && !members.some((m) => m.userId === p.userId)) p.removed = true;
    return { bill, members };
  }
  private async asMember(tripId: string, userId: string) {
    const { bill, members } = await this.load(tripId);
    const me = members.find((m) => m.userId === userId);
    if (!me) throw new BillError("not_a_member");
    return { bill, owner: me.role === "owner" };
  }

  async get(tripId: string) {
    const { bill } = await this.load(tripId);
    return structuredClone({ ...bill, expenses: [...bill.expenses].sort(newestFirst) });
  }
  async save(tripId: string, { base, ...e }: ExpenseInput, userId: string) {
    const { bill, owner } = await this.asMember(tripId, userId);
    bill.currency ??= base;
    if (bill.currency !== base) throw new BillError("bill_currency_changed");
    const old = bill.expenses.find((x) => x.id === e.id);
    if (old && old.createdBy !== userId && !owner) throw new BillError("expense_not_yours");
    const known = new Set(bill.people.map((p) => p.id));
    if (!known.has(e.paidBy) || e.shares.some((s) => !known.has(s.personId))) throw new BillError("expense_invalid");
    if (e.kind === "payment") {
      if (notReady(bill.people).length) throw new BillError("not_everyone_ready");
      const twin = (x: Expense) => x.kind === "payment" && x.paidBy === e.paidBy && x.amount === e.amount && x.shares[0]?.personId === e.shares[0].personId;
      if (!old && bill.expenses.some((x) => twin(x) && Date.now() - Date.parse(x.createdAt) < 600_000)) throw new BillError("already_settled");
    } else this.takeBackReady(bill.people, userId);
    if (old) Object.assign(old, e);
    else bill.expenses.push({ ...e, createdBy: userId, createdAt: new Date().toISOString() });
  }
  async remove(tripId: string, expenseId: string, userId: string) {
    const { bill, owner } = await this.asMember(tripId, userId);
    const old = bill.expenses.find((x) => x.id === expenseId);
    if (!old) throw new BillError("expense_not_found");
    if (old.createdBy !== userId && !owner) throw new BillError("expense_not_yours");
    bill.expenses = bill.expenses.filter((x) => x !== old);
    if (old.kind === "expense") this.takeBackReady(bill.people, userId);
  }
  /** Changing the bill means you weren't done adding after all. */
  private takeBackReady(people: Person[], userId: string) {
    for (const p of people) if (p.userId === userId) p.ready = false;
  }
  async setReady(tripId: string, personId: string, ready: boolean, userId: string) {
    const { bill, owner } = await this.asMember(tripId, userId);
    const p = bill.people.find((x) => x.id === personId && x.userId && !x.removed);
    if (!p) throw new BillError("not_a_member");
    if (p.userId !== userId && !owner) throw new BillError("ready_not_yours");
    p.ready = ready;
  }
  async setCurrency(tripId: string, from: string, to: string, factor: number, userId: string) {
    const { bill, owner } = await this.asMember(tripId, userId);
    if (!owner) throw new BillError("owner_only");
    if ((bill.currency ?? from) !== from) throw new BillError("bill_currency_changed");
    if (from !== to && bill.expenses.some((e) => e.kind === "payment")) throw new BillError("bill_settling");
    bill.currency = to;
    if (from !== to) for (const e of bill.expenses) e.rate = e.currency === to ? 1 : e.rate * factor;
  }
  async addGuest(tripId: string, name: string, userId: string) {
    const { bill } = await this.asMember(tripId, userId);
    const here = bill.people.filter((p) => !p.removed);
    if (here.some((p) => p.name.toLowerCase() === name.toLowerCase())) throw new BillError("guest_name_taken");
    if (here.filter((p) => p.guest).length >= MAX_GUESTS) throw new BillError("too_many_guests");
    const id = crypto.randomUUID();
    bill.people.push({ id, userId: null, name, guest: true, removed: false, ready: false });
    return id;
  }
  async removeGuest(tripId: string, personId: string, userId: string) {
    const { bill } = await this.asMember(tripId, userId);
    if (bill.expenses.some((e) => e.paidBy === personId || e.shares.some((s) => s.personId === personId))) throw new BillError("guest_in_use");
    const p = bill.people.find((x) => x.id === personId && x.guest);
    if (p) p.removed = true;
  }
}

type DbError = { code?: string; message: string } | null;
const notSetUp = (e: DbError) => Boolean(e && ["42P01", "42703", "42883", "PGRST200", "PGRST202", "PGRST205"].includes(e.code ?? ""));
const CODES = Object.keys(BILL_MESSAGES) as BillErrorCode[];

function raise(area: string, error: NonNullable<DbError>): never {
  if (notSetUp(error)) throw new Error(BILL_NOT_SET_UP);
  const code = CODES.find((c) => error.message === c);
  if (code) throw new BillError(code);
  throw new Error(`${area}: ${error.message}`);
}

type ExpenseRow = {
  id: string;
  kind: Expense["kind"];
  title: string;
  category: Category;
  amount: number;
  currency: string;
  rate: number | string;
  paid_by: string;
  split: Expense["split"];
  spent_on: string;
  created_by: string | null;
  created_at: string;
  expense_shares: { person_id: string; amount: number; percent?: number | null }[];
};

export const rowToExpense = (r: ExpenseRow): Expense => ({
  id: r.id,
  kind: r.kind,
  title: r.title,
  category: r.category,
  amount: Number(r.amount),
  currency: r.currency,
  rate: Number(r.rate),
  paidBy: r.paid_by,
  split: r.split,
  spentOn: r.spent_on,
  createdBy: r.created_by,
  createdAt: r.created_at,
  // A fixed order, so leftover cents land on the same person every time.
  shares: (r.expense_shares ?? []).map((s) => ({ personId: s.person_id, amount: Number(s.amount), ...(s.percent == null ? {} : { percent: s.percent }) })).sort((a, b) => a.personId.localeCompare(b.personId)),
});

export class SupabaseBillStore implements BillStore {
  constructor(private readonly db: SupabaseClient) {}

  async get(tripId: string): Promise<Bill | null> {
    const [bill, people, expenses] = await Promise.all([
      this.db.from("trip_bills").select("currency").eq("trip_id", tripId).maybeSingle<{ currency: string }>(),
      this.db
        .from("bill_people")
        .select("id, user_id, name, is_guest, removed_at, ready_at")
        .eq("trip_id", tripId)
        .order("created_at")
        .returns<{ id: string; user_id: string | null; name: string; is_guest: boolean; removed_at: string | null; ready_at: string | null }[]>(),
      this.db
        .from("expenses")
        .select("id, kind, title, category, amount, currency, rate, paid_by, split, spent_on, created_by, created_at, expense_shares(person_id, amount, percent)")
        .eq("trip_id", tripId)
        .is("deleted_at", null)
        .returns<ExpenseRow[]>(),
    ]);
    const error = bill.error ?? people.error ?? expenses.error;
    if (notSetUp(error)) return null;
    if (error) throw new Error(`Could not load the bill: ${error.message}`);
    return {
      currency: bill.data?.currency ?? null,
      people: (people.data ?? []).map((p) => ({ id: p.id, userId: p.user_id, name: p.name, guest: p.is_guest, removed: Boolean(p.removed_at), ready: Boolean(p.ready_at) })),
      expenses: (expenses.data ?? []).map(rowToExpense).sort(newestFirst),
    };
  }

  async save(tripId: string, e: ExpenseInput) {
    const { error } = await this.db.rpc("save_expense", {
      p_trip: tripId,
      p_id: e.id,
      p_kind: e.kind,
      p_title: e.title,
      p_category: e.category,
      p_amount: e.amount,
      p_currency: e.currency,
      p_base: e.base,
      p_rate: e.rate,
      p_paid_by: e.paidBy,
      p_split: e.split,
      p_spent_on: e.spentOn,
      p_shares: e.shares.map((s) => ({ person: s.personId, amount: s.amount, percent: s.percent })),
    });
    if (error) raise("Could not save the expense", error);
  }
  async remove(_tripId: string, expenseId: string) {
    const { error } = await this.db.rpc("delete_expense", { p_id: expenseId });
    if (error) raise("Could not delete the expense", error);
  }
  async setCurrency(tripId: string, from: string, to: string, factor: number) {
    const { error } = await this.db.rpc("set_bill_currency", { p_trip: tripId, p_from: from, p_to: to, p_factor: factor });
    if (error) raise("Could not change the currency", error);
  }
  async addGuest(tripId: string, name: string) {
    const { data, error } = await this.db.rpc("add_bill_guest", { p_trip: tripId, p_name: name });
    if (error) raise("Could not add them", error);
    return data as string;
  }
  async removeGuest(_tripId: string, personId: string) {
    const { error } = await this.db.rpc("remove_bill_guest", { p_person: personId });
    if (error) raise("Could not remove them", error);
  }
  async setReady(_tripId: string, personId: string, ready: boolean) {
    const { error } = await this.db.rpc("set_bill_ready", { p_person: personId, p_ready: ready });
    if (error) raise("Could not update that", error);
  }
}
