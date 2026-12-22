import type { ReceiptOutput } from "@/lib/llm/receipt-reader";
import { allocate, isCurrency, parseMoney } from "./money";
import type { Share } from "./types";

/** Photos of one receipt per scan. */
export const MAX_RECEIPT_PHOTOS = 3;

/** One line of a scanned receipt, still text so people can correct it. `who` empty means everyone involved. */
export type ReceiptLine = { id: number; name: string; original: string; amount: string; extra: boolean; who: string[] };

export type ScannedReceipt = { merchant: string; date: string | null; currency: string | null; lines: ReceiptLine[]; total: string };

/** The reader's answer, checked: unknown currencies and impossible dates are dropped, not guessed. */
export function toScanned(r: ReceiptOutput): ScannedReceipt {
  const iso = /^\d{4}-\d{2}-\d{2}$/.test(r.date) && !Number.isNaN(Date.parse(`${r.date}T00:00:00Z`)) ? r.date : null;
  const currency = r.currency.trim().toUpperCase();
  const lines = [...r.items.map((i) => ({ ...i, extra: false })), ...r.extras.map((e) => ({ ...e, original: "", extra: true }))];
  return {
    merchant: r.merchant.trim().slice(0, 80),
    date: iso,
    currency: isCurrency(currency) ? currency : null,
    lines: lines.slice(0, 100).map((l, id) => ({ id, name: l.name.trim().slice(0, 80), original: l.original.trim().slice(0, 80), amount: l.amount.trim(), extra: l.extra, who: [] })),
    total: r.total.trim(),
  };
}

/** Like parseMoney, but a whole-bill discount can be negative. */
export function parseSigned(text: string, currency: string): number | null {
  const t = text.trim();
  const negative = /^[-−]/.test(t);
  const n = parseMoney(negative ? t.slice(1) : t, currency);
  return n === null ? null : negative ? -n : n;
}

/**
 * Who pays what: each item is shared by whoever had it, then service, tax and
 * discounts follow in proportion to what each person ordered. Adds up exactly.
 * Null when an amount can't be read or the bill doesn't come to more than zero.
 */
export function splitReceipt(lines: ReceiptLine[], involved: string[], currency: string): { amount: number; shares: Share[] } | null {
  const ids = [...involved].sort();
  if (ids.length === 0) return null;
  const items = new Map(ids.map((id) => [id, 0]));
  let itemTotal = 0;
  let extraTotal = 0;
  for (const l of lines) {
    const n = parseSigned(l.amount, currency);
    if (n === null) return null;
    if (l.extra) {
      extraTotal += n;
      continue;
    }
    if (n < 0) return null;
    itemTotal += n;
    const chosen = l.who.filter((id) => items.has(id)).sort();
    const who = chosen.length ? chosen : ids;
    allocate(n, who.map(() => 1)).forEach((part, i) => items.set(who[i], items.get(who[i])! + part));
  }
  const amount = itemTotal + extraTotal;
  if (itemTotal <= 0 || amount <= 0) return null;
  const parts = allocate(Math.abs(extraTotal), ids.map((id) => items.get(id)!));
  const shares = ids.map((personId, i) => ({ personId, amount: items.get(personId)! + (extraTotal < 0 ? -parts[i] : parts[i]) }));
  return { amount, shares: shares.filter((s) => s.amount > 0) };
}
