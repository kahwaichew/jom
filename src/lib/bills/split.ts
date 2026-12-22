import { allocate, formatPercent, parseMoney, parsePercent } from "./money";
import type { Share, Split } from "./types";

/** An even share each in hundredths of a percent, adding up to exactly 100%. */
export const evenPercents = (ids: string[]) => {
  const sorted = [...ids].sort();
  const parts = allocate(10_000, sorted.map(() => 1));
  return new Map(sorted.map((id, i) => [id, parts[i]]));
};

/**
 * What someone typed in the split form, as shares that add up to the amount.
 * `gap` is what's still to be split (minor units, or hundredths of a percent;
 * negative when over), null when something typed can't be read.
 */
export function buildShares(split: Split, amount: number, currency: string, ids: string[], typed: Record<string, string>): { shares: Share[]; gap: number | null } {
  // A fixed order, so leftover cents always land on the same person.
  const sorted = [...ids].sort();
  if (split === "equal") {
    const parts = allocate(amount, sorted.map(() => 1));
    return { shares: sorted.map((personId, i) => ({ personId, amount: parts[i] })), gap: sorted.length ? 0 : amount };
  }
  const read = (id: string) => (!typed[id]?.trim() ? 0 : split === "percent" ? parsePercent(typed[id]) : parseMoney(typed[id], currency));
  const values = sorted.map((personId) => ({ personId, value: read(personId) }));
  if (values.some((v) => v.value === null)) return { shares: [], gap: null };
  const used = values.flatMap((v) => (v.value ? [{ personId: v.personId, value: v.value }] : []));
  const gap = (split === "percent" ? 10_000 : amount) - used.reduce((a, v) => a + v.value, 0);
  if (split === "exact") return { shares: used.map((v) => ({ personId: v.personId, amount: v.value })), gap };
  // Until the percentages reach 100, show each person's part of the amount without topping it up.
  const parts = gap === 0 ? allocate(amount, used.map((v) => v.value)) : used.map((v) => Math.round((amount * v.value) / 10_000));
  return { shares: used.map((v, i) => ({ personId: v.personId, amount: parts[i], percent: v.value })), gap };
}

export const percentInputs = (ids: string[]) => Object.fromEntries([...evenPercents(ids)].map(([id, p]) => [id, formatPercent(p)]));
