import { allocate, convert } from "./money";
import type { Bill, Category, Expense, Person } from "./types";

export type Transfer = { from: string; to: string; amount: number };

/** An expense in the bill's currency: the total, and each person's part of it (adds up exactly). */
export function inBase(e: Expense, base: string) {
  const total = convert(e.amount, e.currency, base, e.rate);
  const parts = allocate(total, e.shares.map((s) => s.amount));
  return { total, shares: e.shares.map((s, i) => ({ personId: s.personId, amount: parts[i] })) };
}

/** What each person is owed (positive) or owes (negative). Always sums to zero. */
export function balances(expenses: Expense[], base: string): Map<string, number> {
  const net = new Map<string, number>();
  const add = (id: string, n: number) => net.set(id, (net.get(id) ?? 0) + n);
  for (const e of expenses) {
    const { total, shares } = inBase(e, base);
    add(e.paidBy, total);
    for (const s of shares) add(s.personId, -s.amount);
  }
  return net;
}

/** Beyond this many people with a balance, exact grouping gets slow and the greedy answer is used as is. */
const EXACT_LIMIT = 16;

/**
 * The fewest payments that settle everyone. Any group whose balances sum to zero
 * settles itself with one payment fewer than its size, so the answer is to split
 * people into as many zero-sum groups as possible (a subset DP), then pay
 * largest-to-largest inside each group.
 */
export function settleUp(net: Map<string, number>): Transfer[] {
  const open = [...net].filter(([, n]) => n !== 0);
  if (open.length === 0) return [];
  if (open.length > EXACT_LIMIT) return greedy(open);

  const n = open.length;
  const size = 1 << n;
  const sum = new Float64Array(size);
  const groups = new Int8Array(size); // most zero-sum groups that can be completed inside this set
  const last = new Int8Array(size); // which person to take out to get there
  for (let mask = 1; mask < size; mask++) {
    const low = 31 - Math.clz32(mask & -mask);
    sum[mask] = sum[mask & (mask - 1)] + open[low][1];
    let best = -1;
    for (let i = 0; i < n; i++) {
      if (mask & (1 << i) && groups[mask ^ (1 << i)] > best) {
        best = groups[mask ^ (1 << i)];
        last[mask] = i;
      }
    }
    groups[mask] = best + (sum[mask] === 0 ? 1 : 0);
  }

  // Walk back: every time the people left sum to zero, a group has just ended.
  const transfers: Transfer[] = [];
  let group: [string, number][] = [];
  for (let mask = size - 1; mask; ) {
    group.push(open[last[mask]]);
    mask ^= 1 << last[mask];
    if (sum[mask] === 0) {
      transfers.push(...greedy(group));
      group = [];
    }
  }
  return transfers.sort((a, b) => b.amount - a.amount);
}

/** Whoever owes most pays whoever is owed most, until done: at most one payment fewer than there are people. */
function greedy(people: [string, number][]): Transfer[] {
  const owes = people.filter(([, n]) => n < 0).map(([id, n]) => ({ id, left: -n }));
  const owed = people.filter(([, n]) => n > 0).map(([id, n]) => ({ id, left: n }));
  const out: Transfer[] = [];
  for (;;) {
    const from = owes.reduce((a, b) => (b.left > a.left ? b : a), { id: "", left: 0 });
    const to = owed.reduce((a, b) => (b.left > a.left ? b : a), { id: "", left: 0 });
    const amount = Math.min(from.left, to.left);
    if (amount <= 0) return out;
    out.push({ from: from.id, to: to.id, amount });
    from.left -= amount;
    to.left -= amount;
  }
}

/** Members who still have expenses to add. Guests can't tap Ready, so nobody waits for them. */
export const notReady = (people: Person[]) => people.filter((p) => p.userId && !p.removed && !p.ready);

/** Everything the Budget tab shows. Payments move balances but are not spending. */
export function summarise(bill: Bill, base: string) {
  const net = balances(bill.expenses, base);
  const byCategory = new Map<Category, number>();
  const spent = new Map<string, number>();
  let total = 0;
  for (const e of bill.expenses) {
    if (e.kind === "payment") continue;
    const b = inBase(e, base);
    total += b.total;
    byCategory.set(e.category, (byCategory.get(e.category) ?? 0) + b.total);
    for (const s of b.shares) spent.set(s.personId, (spent.get(s.personId) ?? 0) + s.amount);
  }
  return {
    total,
    /** Each person's own share of the spending. */
    spent,
    net,
    transfers: settleUp(net),
    categories: [...byCategory].map(([category, amount]) => ({ category, amount })).sort((a, b) => b.amount - a.amount),
  };
}
