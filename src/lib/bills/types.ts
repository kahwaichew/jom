import { z } from "zod";
import { CURRENCIES, MAX_AMOUNT } from "./money";

/** Mirrors public.bill_guest_cap(). */
export const MAX_GUESTS = 8;
export const TITLE_MAX = 80;

export const CATEGORIES = ["stay", "food", "transport", "tickets", "shopping", "other"] as const;
export type Category = (typeof CATEGORIES)[number];

/** Someone on the bill: a trip member, a guest without Jom, or someone who has left. */
export type Person = { id: string; userId: string | null; name: string; guest: boolean; removed: boolean; /** Has added everything they paid. Members only. */ ready: boolean };

/** percent: hundredths of a percent (3333 = 33.33%), only on expenses split by percentage. */
export type Share = { personId: string; amount: number; percent?: number };
export type Split = "equal" | "percent" | "exact";

export type Expense = {
  id: string;
  kind: "expense" | "payment";
  title: string;
  category: Category;
  /** Minor units of `currency`. */
  amount: number;
  currency: string;
  /** 1 unit of `currency` in the bill's currency. */
  rate: number;
  paidBy: string;
  split: Split;
  spentOn: string;
  createdBy: string | null;
  createdAt: string;
  shares: Share[];
};

export type Bill = {
  /** Null until the first expense: the trip's own currency is used. */
  currency: string | null;
  people: Person[];
  /** Newest first. */
  expenses: Expense[];
};

const CurrencyCode = z.enum(CURRENCIES);

export const ExpenseInput = z
  .object({
    id: z.uuid(),
    kind: z.enum(["expense", "payment"]).default("expense"),
    title: z.string().trim().min(1, "What was it for?").max(TITLE_MAX),
    category: z.enum(CATEGORIES).default("other"),
    amount: z.number().int().min(1, "Enter an amount.").max(MAX_AMOUNT),
    currency: CurrencyCode,
    base: CurrencyCode,
    rate: z.number().positive("Enter an exchange rate.").lt(1e9),
    paidBy: z.uuid(),
    split: z.enum(["equal", "percent", "exact"]).default("equal"),
    spentOn: z.iso.date("Pick a date."),
    shares: z.array(z.object({ personId: z.uuid(), amount: z.number().int().min(0), percent: z.number().int().min(0).max(10_000).optional() })).min(1, "Pick at least one person.").max(40),
  })
  .refine((e) => e.shares.reduce((a, s) => a + s.amount, 0) === e.amount, { message: "The shares don't add up to the total.", path: ["shares"] })
  .refine((e) => e.split !== "percent" || e.shares.reduce((a, s) => a + (s.percent ?? 0), 0) === 10_000, { message: "The percentages don't add up to 100%.", path: ["shares"] })
  .refine((e) => new Set(e.shares.map((s) => s.personId)).size === e.shares.length, { message: "Someone is listed twice.", path: ["shares"] })
  .refine((e) => e.currency !== e.base || e.rate === 1, { message: "Check the exchange rate.", path: ["rate"] })
  .refine((e) => e.kind === "expense" || (e.shares.length === 1 && e.shares[0].personId !== e.paidBy), { message: "A payment goes from one person to another.", path: ["shares"] });
export type ExpenseInput = z.output<typeof ExpenseInput>;

export const GuestName = z.string().trim().min(1, "Enter a name.").max(40);

export const BILL_MESSAGES = {
  not_a_member: "You're not in this trip any more.",
  expense_invalid: "That expense doesn't add up. Check who paid and the split.",
  expense_not_found: "That expense has been deleted.",
  expense_not_yours: "Only the person who added this, or the trip's owner, can change it.",
  bill_currency_changed: "The bill's currency was changed while this was open. Close it and add it again.",
  bill_full: "This trip has reached 500 expenses.",
  bill_settling: "The currency is fixed once someone has recorded a payment.",
  owner_only: "Only the trip's owner can change the currency.",
  guest_name_taken: "Someone on the bill already has that name.",
  too_many_guests: `A bill can have up to ${MAX_GUESTS} people without Jom.`,
  not_everyone_ready: "Someone is still adding expenses, so the amounts may change. Settle once everyone is ready.",
  already_settled: "This payment was already marked as settled a moment ago.",
  ready_not_yours: "Only they, or the trip's owner, can change that.",
  guest_in_use: "They're part of an expense. Change or delete it first.",
} as const;
export type BillErrorCode = keyof typeof BILL_MESSAGES;

export class BillError extends Error {
  constructor(readonly code: BillErrorCode) {
    super(code);
  }
}
