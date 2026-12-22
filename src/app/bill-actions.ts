"use server";

import { redirect } from "next/navigation";
import { signInUrl } from "@/lib/auth/next-path";
import { isCurrency } from "@/lib/bills/money";
import { exchangeRate } from "@/lib/bills/rates";
import { BILL_MESSAGES, BillError, ExpenseInput, GuestName } from "@/lib/bills/types";
import type { BillStore } from "@/lib/bills/store";
import { reportError } from "@/lib/observability/report";
import { currentUserId } from "@/lib/session/user";
import { billStore, groupStore } from "@/lib/store";

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

/** Runs a change to the bill as a trip member. No AI anywhere here, so no cost sheet: split bill is free. */
async function asMember<T extends object>(area: string, tripId: string, run: (bills: BillStore, userId: string) => Promise<Result<T>>): Promise<Result<T>> {
  const userId = await currentUserId();
  if (!userId) redirect(signInUrl(`/trips/${tripId}/budget`));
  try {
    if (!(await (await groupStore()).roleOf(tripId, userId))) return { ok: false, error: BILL_MESSAGES.not_a_member };
    return await run(await billStore(), userId);
  } catch (e) {
    if (e instanceof BillError) return { ok: false, error: BILL_MESSAGES[e.code] };
    console.error(`[${area}]`, e instanceof Error ? e.message : e);
    reportError(e, { area });
    return { ok: false, error: e instanceof Error && e.message.includes("migration") ? e.message : "That didn't go through. Please try again." };
  }
}

/** Adds an expense or a payment, or changes one with the same id. */
export async function saveExpense(tripId: string, input: unknown): Promise<Result> {
  const parsed = ExpenseInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Please check the expense." };
  return asMember("bill-save", tripId, async (bills, userId) => {
    await bills.save(tripId, parsed.data, userId);
    return { ok: true };
  });
}

export async function deleteExpense(tripId: string, expenseId: string): Promise<Result> {
  return asMember("bill-delete", tripId, async (bills, userId) => {
    await bills.remove(tripId, expenseId, userId);
    return { ok: true };
  });
}

/** Today's rate for the expense form: 1 unit of `from` in `to`, or null when it can't be fetched. */
export async function getRate(from: string, to: string): Promise<number | null> {
  if (!(await currentUserId()) || !isCurrency(from) || !isCurrency(to)) return null;
  return exchangeRate(from, to);
}

export async function changeBillCurrency(tripId: string, from: string, to: string): Promise<Result> {
  if (!isCurrency(from) || !isCurrency(to)) return { ok: false, error: "Pick a currency from the list." };
  return asMember("bill-currency", tripId, async (bills, userId) => {
    const factor = await exchangeRate(from, to);
    if (!factor) return { ok: false, error: "Couldn't get today's exchange rate. Please try again later." };
    await bills.setCurrency(tripId, from, to, factor, userId);
    return { ok: true };
  });
}

export async function addGuest(tripId: string, name: string): Promise<Result> {
  const parsed = GuestName.safeParse(name);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Enter a name." };
  return asMember("bill-guest-add", tripId, async (bills, userId) => {
    await bills.addGuest(tripId, parsed.data, userId);
    return { ok: true };
  });
}

export async function removeGuest(tripId: string, personId: string): Promise<Result> {
  return asMember("bill-guest-remove", tripId, async (bills, userId) => {
    await bills.removeGuest(tripId, personId, userId);
    return { ok: true };
  });
}

/** "I've added everything": yourself, or anyone in the trip when you own it. */
export async function setReady(tripId: string, personId: string, ready: boolean): Promise<Result> {
  return asMember("bill-ready", tripId, async (bills, userId) => {
    await bills.setReady(tripId, personId, ready === true, userId);
    return { ok: true };
  });
}
