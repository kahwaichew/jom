"use client";

import { useCallback, useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeftRight, BedDouble, Bus, Check, ChevronDown, Clock, Plus, Receipt, Settings2, ShoppingBag, Ticket, Utensils } from "lucide-react";
import { setReady } from "@/app/bill-actions";
import { Spinner } from "@/components/ui/Spinner";
import { inBase, notReady, summarise, type Transfer } from "@/lib/bills/balances";
import { formatMoney } from "@/lib/bills/money";
import type { Bill, Category, Expense, Person } from "@/lib/bills/types";
import { shortDate } from "@/lib/format";
import type { Role } from "@/lib/groups/types";
import { browserSupabase } from "@/lib/supabase/browser";
import { type ExpenseDraft, ReceiptSheet, type ScanCopy } from "./ReceiptSheet";
import { BillSettings, ExpenseSheet, PaymentSheet, RATES_CREDIT } from "./BillSheets";

const LOOK: Record<Category, { label: string; icon: typeof Bus; bar: string; tile: string }> = {
  stay: { label: "Stay", icon: BedDouble, bar: "bg-forest", tile: "bg-lime-soft text-forest" },
  food: { label: "Food", icon: Utensils, bar: "bg-coral", tile: "bg-coral-soft text-coral-text" },
  transport: { label: "Transport", icon: Bus, bar: "bg-day-4", tile: "bg-day-4/15 text-day-4" },
  tickets: { label: "Tickets", icon: Ticket, bar: "bg-day-2", tile: "bg-day-2/10 text-day-2" },
  shopping: { label: "Shopping", icon: ShoppingBag, bar: "bg-day-3", tile: "bg-day-3/10 text-day-3" },
  other: { label: "Other", icon: Receipt, bar: "bg-mute", tile: "bg-mist text-mute" },
};

type Open = { sheet: "expense"; expense?: Expense; draft?: ExpenseDraft } | { sheet: "receipt" } | { sheet: "payment"; transfer: Transfer; payment?: Expense } | { sheet: "settings" } | null;

/** The Budget tab: what the trip cost, who owes whom, and every expense (ADR 0028). */
export function BillView({ tripId, viewerId, role, bill, base, scan }: { /** The cost sheet for scanning, "locked" on the free plan, or undefined when AI is off. */ scan?: ScanCopy | "locked"; tripId: string; viewerId: string; role: Role; bill: Bill; base: string }) {
  const router = useRouter();
  const [open, setOpen] = useState<Open>(null);
  // Amounts on screen are out of date until this ends, so Settled waits for it.
  const [refreshing, startRefresh] = useTransition();
  const close = useCallback(() => setOpen(null), []);
  const sums = useMemo(() => summarise(bill, base), [bill, base]);
  const me = bill.people.find((p) => p.userId === viewerId)?.id;
  const byId = useMemo(() => new Map(bill.people.map((p) => [p.id, p])), [bill.people]);
  const nameOf = (id: string) => {
    const p = byId.get(id);
    if (!p) return "Someone";
    if (id === me) return "You";
    return p.removed && p.name !== "Former traveller" ? `${p.name} (left)` : p.name;
  };
  const canEdit = (e?: Expense) => !e || role === "owner" || e.createdBy === viewerId;

  // Someone else changed the bill: Realtime when Supabase is on, polling in demo mode.
  useEffect(() => {
    const supabase = browserSupabase();
    const refresh = () => {
      if (document.visibilityState === "visible") router.refresh();
    };
    document.addEventListener("visibilitychange", refresh);
    if (!supabase) {
      const timer = setInterval(refresh, 5000);
      return () => {
        clearInterval(timer);
        document.removeEventListener("visibilitychange", refresh);
      };
    }
    let channel = supabase.channel(`trip-bill:${tripId}`);
    for (const table of ["expenses", "bill_people", "trip_bills"])
      channel = channel.on("postgres_changes", { event: "*", schema: "public", table, filter: `trip_id=eq.${tripId}` }, refresh);
    channel.subscribe();
    return () => {
      document.removeEventListener("visibilitychange", refresh);
      void supabase.removeChannel(channel);
    };
  }, [router, tripId]);

  const saved = () => {
    if (open?.sheet !== "settings") close();
    startRefresh(() => router.refresh());
  };
  // Mine first: that's what someone opens this tab to see.
  const mine = sums.transfers.filter((t) => t.from === me || t.to === me);
  const others = sums.transfers.filter((t) => t.from !== me && t.to !== me);
  const active = bill.people.filter((p) => !p.removed);
  // Final amounts wait until every member has added what they paid (ADR 0029).
  const waiting = notReady(bill.people);
  const final = waiting.length === 0;
  const shared = active.length > 1 && bill.expenses.length > 0;
  const myNet = me ? (sums.net.get(me) ?? 0) : 0;
  const converted = bill.expenses.some((e) => e.currency !== base);
  const editing = open?.sheet === "expense" ? open.expense : undefined;
  // People who left still show on the expenses they were part of.
  const forSheet = bill.people.filter((p) => !p.removed || editing?.paidBy === p.id || editing?.shares.some((s) => s.personId === p.id));

  return (
    <div className="mt-4 grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_340px] lg:gap-6">
      <div className="grid gap-4 lg:order-2">
        <section aria-label="Summary" className="rounded-[18px] bg-forest p-4 text-white md:p-5">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs opacity-80">Trip total</p>
              <p className="break-words text-3xl font-extrabold text-lime tabular-nums">{formatMoney(sums.total, base)}</p>
              {me && active.length > 1 && <p className="text-xs opacity-80">{formatMoney(sums.spent.get(me) ?? 0, base)} is your share</p>}
            </div>
            <button
              type="button"
              onClick={() => setOpen({ sheet: "settings" })}
              aria-label={`People and currency, now ${base}`}
              className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-white/10 px-3 text-xs font-bold"
            >
              <Settings2 className="size-4" /> {base}
            </button>
          </div>
          {shared && !final && (
            <p className="mt-3 rounded-xl bg-white/10 p-2.5 text-sm font-bold">
              {myNet === 0 ? "So far you're even." : myNet > 0 ? "So far you're owed " : "So far you owe "}
              {myNet !== 0 && <span className="whitespace-nowrap tabular-nums text-lime">{formatMoney(Math.abs(myNet), base)}</span>}
            </p>
          )}
          {final && mine.length > 0 && (
            <ul className="mt-3 grid gap-2">
              {mine.map((t) => (
                <li key={`${t.from}${t.to}`} className="flex items-center gap-3 rounded-xl bg-white/10 p-2.5">
                  <p className="min-w-0 flex-1 text-sm font-bold">
                    {t.from === me ? `You owe ${nameOf(t.to)} ` : `${nameOf(t.from)} owes you `}
                    <span className="whitespace-nowrap tabular-nums text-lime">{formatMoney(t.amount, base)}</span>
                  </p>
                  <button type="button" disabled={refreshing} onClick={() => setOpen({ sheet: "payment", transfer: t })} className="disabled:opacity-50 h-9 shrink-0 rounded-[10px] bg-lime px-3 text-xs font-extrabold text-forest">
                    Settled
                  </button>
                </li>
              ))}
            </ul>
          )}
          {shared && final && mine.length === 0 && <p className="mt-3 rounded-xl bg-white/10 p-2.5 text-sm font-bold">You&apos;re all settled up.</p>}
        </section>

        {shared && <ReadyCard tripId={tripId} members={active.filter((p) => p.userId)} me={me} owner={role === "owner"} nameOf={nameOf} payments={sums.transfers.length} onSaved={() => router.refresh()} />}

        {final && others.length > 0 && (
          <section className="rounded-[18px] bg-card p-4 shadow-[0_0_0_1px_var(--color-line)]">
            <h2 className="text-sm font-extrabold">Between the others</h2>
            <ul className="mt-1 divide-y divide-line">
              {others.map((t) => (
                <li key={`${t.from}${t.to}`} className="flex min-h-12 items-center gap-2 py-1 text-sm">
                  <span className="min-w-0 flex-1">
                    {nameOf(t.from)} owes {nameOf(t.to)} <b className="whitespace-nowrap tabular-nums">{formatMoney(t.amount, base)}</b>
                  </span>
                  <button type="button" disabled={refreshing} onClick={() => setOpen({ sheet: "payment", transfer: t })} className="disabled:opacity-50 h-9 shrink-0 rounded-[10px] px-3 text-xs font-bold text-forest ring-[1.5px] ring-line">
                    Settled
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}

        {sums.categories.length > 0 && (
          <section className="hidden rounded-[18px] bg-card p-4 shadow-[0_0_0_1px_var(--color-line)] lg:block">
            <Categories categories={sums.categories} total={sums.total} base={base} />
          </section>
        )}
      </div>

      <div className="grid min-w-0 gap-4">
        <section>
          <div className="flex items-center justify-between">
            <h2 className="text-base font-extrabold">Expenses{bill.expenses.length > 0 && <span className="font-semibold text-mute"> · {bill.expenses.length}</span>}</h2>
            <button type="button" onClick={() => setOpen({ sheet: "expense" })} className="inline-flex h-10 items-center gap-1.5 rounded-full bg-lime px-4 text-sm font-extrabold text-forest">
              <Plus className="size-4" /> Add expense
            </button>
          </div>
          {bill.expenses.length === 0 ? (
            <div className="mt-3 rounded-[18px] bg-card p-6 text-center shadow-[0_0_0_1px_var(--color-line)]">
              <p className="font-extrabold">Nothing on the bill yet</p>
              <p className="mx-auto mt-1 max-w-sm text-sm text-mute">
                {active.length > 1
                  ? "Add what you paid and who it was for. Jom works out who owes whom, with the fewest payments."
                  : "Add what you spend to see the trip's total. Travelling with others? Invite them, or add people who don't use Jom."}
              </p>
              {active.length === 1 && (
                <button type="button" onClick={() => setOpen({ sheet: "settings" })} className="mt-3 h-10 rounded-full px-4 text-sm font-bold text-forest ring-[1.5px] ring-line">
                  Add people
                </button>
              )}
            </div>
          ) : (
            <ul className="mt-3 divide-y divide-line overflow-hidden rounded-[18px] bg-card shadow-[0_0_0_1px_var(--color-line)]">
              {bill.expenses.map((e) => (
                <li key={e.id}>
                  <Row
                    expense={e}
                    base={base}
                    nameOf={nameOf}
                    everyone={active.length > 1 && active.every((p) => e.shares.some((s) => s.personId === p.id))}
                    onOpen={() =>
                      setOpen(e.kind === "payment" ? { sheet: "payment", payment: e, transfer: { from: e.paidBy, to: e.shares[0]?.personId ?? "", amount: e.amount } } : { sheet: "expense", expense: e })
                    }
                  />
                </li>
              ))}
            </ul>
          )}
          {converted && (
            <p className="mt-2 text-xs text-mute">
              Other currencies are counted at the rate saved with each expense.{" "}
              <a href={RATES_CREDIT.href} target="_blank" rel="noreferrer" className="underline">
                {RATES_CREDIT.label}
              </a>
            </p>
          )}
        </section>
        {sums.categories.length > 0 && (
          <section className="rounded-[18px] bg-card p-4 shadow-[0_0_0_1px_var(--color-line)] lg:hidden">
            <Categories categories={sums.categories} total={sums.total} base={base} />
          </section>
        )}
      </div>

      {open?.sheet === "expense" && (
        <ExpenseSheet tripId={tripId} base={base} nameOf={nameOf} people={forSheet} me={me} meReady={bill.people.some((p) => p.id === me && p.ready) && active.length > 1} expense={open.expense} draft={open.draft} scan={open.expense || open.draft || !scan ? undefined : scan === "locked" ? "locked" : () => setOpen({ sheet: "receipt" })} canEdit={canEdit(open.expense)} onClose={close} onSaved={saved} />
      )}
      {open?.sheet === "receipt" && scan && scan !== "locked" && (
        <ReceiptSheet tripId={tripId} base={base} people={active} nameOf={nameOf} confirm={scan} onClose={close} onDone={(draft) => setOpen({ sheet: "expense", draft })} />
      )}
      {open?.sheet === "payment" && (
        <PaymentSheet tripId={tripId} base={base} nameOf={nameOf} transfer={open.transfer} payment={open.payment} canEdit={canEdit(open.payment)} onClose={close} onSaved={saved} />
      )}
      {open?.sheet === "settings" && <BillSettings tripId={tripId} base={base} nameOf={nameOf} bill={bill} owner={role === "owner"} onClose={close} onSaved={saved} />}
    </div>
  );
}

/** Who has added everything they paid. Once all members are ready, the final amounts show. */
function ReadyCard({
  tripId,
  members,
  me,
  owner,
  nameOf,
  payments,
  onSaved,
}: {
  tripId: string;
  members: Person[];
  me: string | undefined;
  owner: boolean;
  nameOf: (id: string) => string;
  payments: number;
  onSaved: () => void;
}) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  // Phones start with one row, so the expenses stay in view. Wide screens always show it all.
  const [open, setOpen] = useState(false);
  const mine = members.find((p) => p.id === me);
  const ready = members.filter((p) => p.ready).length;
  const all = ready === members.length;
  const set = (personId: string, value: boolean) =>
    start(async () => {
      setError(null);
      const r = await setReady(tripId, personId, value).catch(() => ({ ok: false as const, error: "You seem to be offline. Nothing was saved." }));
      if (r.ok) onSaved();
      else setError(r.error);
    });
  const title = all ? "Everyone's ready" : "Ready to settle?";
  const count = (
    <span className="shrink-0 rounded-full bg-lime-soft px-2 py-0.5 text-xs font-bold text-lime-text">
      {ready} of {members.length}
    </span>
  );
  return (
    <section className="rounded-[18px] bg-card px-4 py-2 shadow-[0_0_0_1px_var(--color-line)] lg:py-4">
      <div className="flex items-center gap-2">
        <h2 className="min-w-0 flex-1 text-sm font-extrabold">
          <button type="button" aria-expanded={open} aria-controls="ready-details" onClick={() => setOpen(!open)} className="flex min-h-11 w-full items-center gap-2 text-left lg:hidden">
            {title}
            {count}
            <ChevronDown className={`size-4 shrink-0 text-mute transition-transform ${open ? "rotate-180" : ""}`} aria-hidden="true" />
          </button>
          <span className="hidden items-center justify-between gap-2 lg:flex">
            {title}
            {count}
          </span>
        </h2>
        {mine && !mine.ready && (
          <button type="button" disabled={pending} onClick={() => set(mine.id, true)} className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-[10px] bg-lime px-3 text-xs font-extrabold text-forest disabled:opacity-50 lg:hidden">
            {pending && <Spinner className="size-3.5" />} I&apos;m ready
          </button>
        )}
      </div>
      {error && (
        <p role="alert" className="mt-1 text-xs font-semibold text-coral-text">
          {error}
        </p>
      )}
      <div id="ready-details" className={`pb-2 lg:block lg:pb-0 ${open ? "" : "hidden"}`}>
        <p className="mt-1 text-xs text-mute">
          {!all
            ? "Tap ready once you've added everything you paid. When everyone is ready, Jom works out who pays whom, with the fewest payments."
            : payments === 0
              ? "Everything is settled."
              : `${payments} ${payments === 1 ? "payment settles" : "payments settle"} the whole trip. Tap Settled once the money is handed over.`}
        </p>
        {!all && (
          <ul className="mt-2 divide-y divide-line">
            {members.map((p) => (
              <li key={p.id} className="flex min-h-11 items-center gap-2 py-1 text-sm font-semibold">
                {p.ready ? <Check className="size-4 shrink-0 text-lime-text" aria-hidden="true" /> : <Clock className="size-4 shrink-0 text-mute" aria-hidden="true" />}
                <span className="min-w-0 flex-1 truncate">{nameOf(p.id)}</span>
                <span className="text-xs font-medium text-mute">{p.ready ? "Ready" : "Still adding"}</span>
                {owner && p.id !== me && !p.ready && (
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => set(p.id, true)}
                    aria-label={`Mark ${nameOf(p.id)} ready`}
                    className="h-8 shrink-0 rounded-[10px] px-2.5 text-xs font-bold text-forest ring-[1.5px] ring-line disabled:opacity-50"
                  >
                    Mark ready
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
        {mine &&
          (mine.ready ? (
            <button type="button" disabled={pending} onClick={() => set(mine.id, false)} className="mt-2 text-xs font-bold text-forest underline-offset-2 hover:underline disabled:opacity-50">
              I have more to add
            </button>
          ) : (
            <button type="button" disabled={pending} onClick={() => set(mine.id, true)} className="mt-3 hidden h-11 w-full items-center justify-center gap-2 rounded-[14px] bg-lime text-sm font-extrabold text-forest disabled:opacity-50 lg:inline-flex">
              {pending ? <Spinner className="size-4" /> : <Check className="size-4" />} I&apos;m ready
            </button>
          ))}
      </div>
    </section>
  );
}

function Row({ expense: e, base, nameOf, everyone, onOpen }: { expense: Expense; base: string; nameOf: (id: string) => string; everyone: boolean; onOpen: () => void }) {
  const payment = e.kind === "payment";
  const Icon = payment ? ArrowLeftRight : LOOK[e.category].icon;
  const only = e.shares.length === 1 ? e.shares[0].personId : null;
  const who = everyone ? "everyone" : only ? (nameOf(only) === "You" ? "you" : nameOf(only)) : `${e.shares.length} people`;
  return (
    <button type="button" onClick={onOpen} className="flex w-full items-center gap-3 p-3 text-left hover:bg-mist">
      <span className={`grid size-10 shrink-0 place-items-center rounded-[12px] ${payment ? "bg-lime-soft text-lime-text" : LOOK[e.category].tile}`}>
        <Icon className="size-5" aria-hidden="true" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-bold">{payment ? `${nameOf(e.paidBy)} paid ${who} back` : e.title}</span>
        <span className="block truncate text-xs text-mute">
          {payment ? "" : `${nameOf(e.paidBy)} paid${e.shares.length === 1 && only === e.paidBy ? "" : ` · for ${who}`} · `}
          {shortDate(e.spentOn)}
        </span>
      </span>
      <span className="shrink-0 text-right">
        <span className={`block text-sm font-extrabold tabular-nums ${payment ? "text-lime-text" : ""}`}>{formatMoney(inBase(e, base).total, base)}</span>
        {e.currency !== base && <span className="block text-xs tabular-nums text-mute">{formatMoney(e.amount, e.currency, { code: true })}</span>}
      </span>
    </button>
  );
}

function Categories({ categories, total, base }: { categories: { category: Category; amount: number }[]; total: number; base: string }) {
  return (
    <>
      <h2 className="text-sm font-extrabold">By type</h2>
      <ul className="mt-2 grid gap-2.5">
        {categories.map(({ category, amount }) => (
          <li key={category}>
            <span className="flex justify-between gap-2 text-sm font-semibold">
              <span>{LOOK[category].label}</span>
              <span className="tabular-nums">{formatMoney(amount, base)}</span>
            </span>
            <span className="mt-1 block h-2 overflow-hidden rounded-full bg-mist" aria-hidden="true">
              <span className={`block h-full rounded-full ${LOOK[category].bar}`} style={{ width: `${Math.max(2, (amount / total) * 100)}%` }} />
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}
