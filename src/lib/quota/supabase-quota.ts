import type { SupabaseClient } from "@supabase/supabase-js";
import {
  ACTION_METER,
  MONTHLY_LIMITS,
  QuotaExceededError,
  type AiAction,
  type Meter,
  type QuotaSnapshot,
  type QuotaStore,
  type UsageRecord,
} from "./quota";

const DB_METER: Record<Meter, string> = { plans: "plans", aiEdits: "ai_edits" };

function monthKey(d = new Date()) {
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}
function nextMonthStart(d = new Date()) {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1)).toISOString().slice(0, 10);
}

/**
 * Quota backed by the `usage_ledger` table. Reserving goes through the
 * `reserve_usage` SQL function, which locks per user so two tabs cannot both
 * take the last free plan. Refunds and token logging run with the system client.
 */
export class SupabaseQuotaStore implements QuotaStore {
  /**
   * @param db acts as the user (or the system, for jobs).
   * @param limitsDb reads `quota_overrides`. The server's secret-key client, so a
   *   test account's limits never depend on Data API grants or policies; the
   *   database applies the same limits in `reserve_usage` either way.
   */
  constructor(
    private readonly db: SupabaseClient,
    private readonly limitsDb: SupabaseClient = db,
  ) {}

  /** The user's own limits, or null for the free tier. Throws only on a database error. */
  async limits(userId: string): Promise<{ plans: number; ai_edits: number } | null> {
    const { data, error } = await this.limitsDb.from("quota_overrides").select("plans, ai_edits").eq("user_id", userId).maybeSingle();
    if (error) throw new Error(error.message);
    return data as { plans: number; ai_edits: number } | null;
  }

  async snapshot(userId: string): Promise<QuotaSnapshot> {
    const { data, error } = await this.db
      .from("usage_ledger")
      .select("meter")
      .eq("user_id", userId)
      .eq("month", monthKey())
      .eq("refunded", false);
    if (error) throw new Error(`Could not read usage: ${error.message}`);
    const rows = data ?? [];
    // Test accounts have their own limits (migration 20261217). Missing table or row: free tier.
    const override = await this.limits(userId).catch((e: Error) => {
      console.error("[quota] could not read quota_overrides (has migration 20261217 run?)", e.message);
      return null;
    });
    return {
      tier: override ? "tester" : "free",
      used: { plans: rows.filter((r) => r.meter === "plans").length, aiEdits: rows.filter((r) => r.meter === "ai_edits").length },
      limits: override ? { plans: override.plans, aiEdits: override.ai_edits } : MONTHLY_LIMITS.free,
      resetsOn: nextMonthStart(),
    };
  }

  async reserve(_userId: string, action: AiAction, ref: string) {
    const meter = ACTION_METER[action];
    const { error } = await this.db.rpc("reserve_usage", {
      p_meter: DB_METER[meter],
      p_ref: ref,
      // Ignored by the database since migration 20261217, which reads limits itself.
      p_limit: MONTHLY_LIMITS.free[meter],
    });
    if (error?.message.includes("quota_exceeded")) throw new QuotaExceededError();
    if (error) throw new Error(`Could not reserve usage: ${error.message}`);
  }

  async refund(userId: string, ref: string) {
    const { error } = await this.db.from("usage_ledger").update({ refunded: true }).eq("user_id", userId).eq("ref", ref);
    if (error) throw new Error(`Could not refund usage: ${error.message}`);
  }

  async record(userId: string, ref: string, usage: UsageRecord) {
    const { error } = await this.db
      .from("usage_ledger")
      .update({ model: usage.model, input_tokens: usage.inputTokens, output_tokens: usage.outputTokens, cost_usd: usage.costUsd })
      .eq("user_id", userId)
      .eq("ref", ref);
    if (error) throw new Error(`Could not record usage: ${error.message}`);
  }
}
