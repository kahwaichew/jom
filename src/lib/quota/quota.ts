/**
 * Every action that costs LLM tokens is listed here, with how it is counted.
 * The UI shows this text on a confirm sheet before anything runs (Chew's rule:
 * no AI spend without an explicit tap).
 */
export type AiAction = "generate_plan" | "edit_plan" | "add_stay" | "replan_day" | "add_links" | "scan_receipt" | "write_guide";
export type Meter = "plans" | "aiEdits";

export const ACTION_METER: Record<AiAction, Meter> = {
  generate_plan: "plans",
  edit_plan: "aiEdits",
  add_stay: "aiEdits",
  replan_day: "aiEdits",
  add_links: "aiEdits",
  scan_receipt: "aiEdits",
  write_guide: "aiEdits",
};

export const ACTION_LABEL: Record<AiAction, string> = {
  generate_plan: "Generate plan",
  edit_plan: "Edit with AI",
  add_stay: "Add your hotel",
  replan_day: "Replan this day",
  add_links: "Add saved links to this trip",
  scan_receipt: "Scan a receipt",
  write_guide: "Write the travel guide",
};

/**
 * How many units an action uses at most. Adding a booked hotel far from Jom's
 * suggested area re-plans several days, so it costs 5 AI edits; one within
 * 2 km of it costs 1 (Chew's calls, Dec 16; see stayUnits). Everything else 1.
 */
export const ACTION_UNITS: Partial<Record<AiAction, number>> = { add_stay: 5 };
export const unitsFor = (action: AiAction) => ACTION_UNITS[action] ?? 1;

/** Ledger refs for an action's units: the first is the ref itself, so 1-unit actions are unchanged. */
export const unitRefs = (ref: string, units: number) => Array.from({ length: units }, (_, i) => (i === 0 ? ref : `${ref}#${i + 1}`));

/** Reserves every unit of an action, or none: if one fails, the ones taken are given back. */
export async function reserveUnits(store: QuotaStore, userId: string, action: AiAction, ref: string, units = unitsFor(action)): Promise<void> {
  const taken: string[] = [];
  try {
    for (const r of unitRefs(ref, units)) {
      await store.reserve(userId, action, r);
      taken.push(r);
    }
  } catch (e) {
    await Promise.all(taken.map((r) => store.refund(userId, r).catch(() => {})));
    throw e;
  }
}

export async function refundUnits(store: QuotaStore, userId: string, ref: string, units: number): Promise<void> {
  await Promise.all(unitRefs(ref, units).map((r) => store.refund(userId, r)));
}

/** "tester": an account with limits set by hand in `quota_overrides`, for testing. */
export type Tier = "free" | "plus" | "trip_pass" | "tester";
/** Receipt scanning is for paid plans (Chew, Dec 22). None is on sale yet, so today that means test accounts. */
export const canScanReceipts = (tier: Tier) => tier !== "free";
/** Longest trip each tier can plan (Chew: free plan up to 8 days, Dec 16). */
export const MAX_TRIP_DAYS: Record<Tier, number> = { free: 8, plus: 21, trip_pass: 21, tester: 21 };

export const MONTHLY_LIMITS: Record<Tier, Record<Meter, number>> = {
  free: { plans: 3, aiEdits: 10 },
  plus: { plans: 20, aiEdits: 200 },
  trip_pass: { plans: 3, aiEdits: 50 },
  tester: { plans: 1000, aiEdits: 1000 },
};

export type QuotaSnapshot = { tier: Tier; used: Record<Meter, number>; limits: Record<Meter, number>; resetsOn: string };

/** Usage for someone with no account yet: nothing used. Avoids a database call. */
export function emptySnapshot(d = new Date()): QuotaSnapshot {
  return {
    tier: "free",
    used: { plans: 0, aiEdits: 0 },
    limits: MONTHLY_LIMITS.free,
    resetsOn: new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1)).toISOString().slice(0, 10),
  };
}

export function remaining(s: QuotaSnapshot, meter: Meter): number {
  return Math.max(0, s.limits[meter] - s.used[meter]);
}

/** "Generate plan: uses 1 of your 3 free plans this month (2 left after this)". */
export function confirmCopy(action: AiAction, s: QuotaSnapshot, units = unitsFor(action)): { title: string; detail: string; allowed: boolean } {
  const meter = ACTION_METER[action];
  const left = remaining(s, meter);
  const noun = meter === "plans" ? "plan" : "AI edit";
  const tierWord = s.tier === "free" ? "free " : "";
  if (left <= 0) {
    return {
      title: ACTION_LABEL[action],
      detail: `You have used all ${s.limits[meter]} ${tierWord}${noun}s this month. They reset on ${s.resetsOn}.`,
      allowed: false,
    };
  }
  if (left < units) {
    return {
      title: ACTION_LABEL[action],
      detail: `This uses ${units} ${noun}s and you have ${left} left this month. They reset on ${s.resetsOn}.`,
      allowed: false,
    };
  }
  if (s.tier === "tester") {
    return { title: ACTION_LABEL[action], detail: `Test account: uses ${units}, ${left} ${noun}s left this month.`, allowed: true };
  }
  return {
    title: ACTION_LABEL[action],
    detail: `Uses ${units} of your ${s.limits[meter]} ${tierWord}${noun}s this month (${left - units} left after this).`,
    allowed: true,
  };
}

export type UsageRecord = { model: string; inputTokens: number; outputTokens: number; costUsd: number };

export interface QuotaStore {
  snapshot(userId: string): Promise<QuotaSnapshot>;
  /** Reserve before queueing the job; throws when nothing is left. */
  reserve(userId: string, action: AiAction, ref: string): Promise<void>;
  /** Give the unit back when a job fails or is cancelled. */
  refund(userId: string, ref: string): Promise<void>;
  /** Log tokens and cost against the reserved row, for the cost dashboard. */
  record(userId: string, ref: string, usage: UsageRecord): Promise<void>;
}

export class QuotaExceededError extends Error {
  constructor() {
    super("Monthly limit reached");
    this.name = "QuotaExceededError";
  }
}

function monthKey(d = new Date()) {
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}
function nextMonthStart(d = new Date()) {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1)).toISOString().slice(0, 10);
}

/** In-memory ledger with the same semantics as the `reserve_usage` SQL function. */
export class MemoryQuotaStore implements QuotaStore {
  private ledger: { userId: string; month: string; meter: Meter; ref: string; refunded: boolean; usage?: UsageRecord }[] = [];

  async snapshot(userId: string): Promise<QuotaSnapshot> {
    const month = monthKey();
    const rows = this.ledger.filter((r) => r.userId === userId && r.month === month && !r.refunded);
    return {
      tier: "free",
      used: { plans: rows.filter((r) => r.meter === "plans").length, aiEdits: rows.filter((r) => r.meter === "aiEdits").length },
      limits: MONTHLY_LIMITS.free,
      resetsOn: nextMonthStart(),
    };
  }

  async reserve(userId: string, action: AiAction, ref: string) {
    const snap = await this.snapshot(userId);
    const meter = ACTION_METER[action];
    if (remaining(snap, meter) <= 0) throw new QuotaExceededError();
    this.ledger.push({ userId, month: monthKey(), meter, ref, refunded: false });
  }

  async refund(userId: string, ref: string) {
    for (const r of this.ledger) if (r.userId === userId && r.ref === ref) r.refunded = true;
  }

  async record(userId: string, ref: string, usage: UsageRecord) {
    for (const r of this.ledger) if (r.userId === userId && r.ref === ref) r.usage = usage;
  }
}

const g = globalThis as unknown as { __jomQuota?: MemoryQuotaStore };
/** The in-memory store, shared across a dev server's requests. */
export function memoryQuotaStore(): MemoryQuotaStore {
  g.__jomQuota ??= new MemoryQuotaStore();
  return g.__jomQuota;
}
