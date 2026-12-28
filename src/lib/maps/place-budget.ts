import "server-only";
import { reportError } from "@/lib/observability/report";
import { createSystemClient } from "@/lib/supabase/server";
import { supabaseEnv } from "@/lib/supabase/env";

type Env = Partial<Record<string, string | undefined>>;

const SERVICE = "google-places";
const DEFAULT_A_DAY = 200;

/** Google place searches Jom may make a day, for the whole app. JOM_GOOGLE_PLACES_A_DAY changes it; 0 stops them. */
export function placeSearchesADay(env: Env = process.env): number {
  const set = env.JOM_GOOGLE_PLACES_A_DAY?.trim();
  return set && /^\d{1,6}$/.test(set) ? Number(set) : DEFAULT_A_DAY;
}

/** Google's billing day, and the one take_map_requests counts by. */
const pacificDay = (now = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles", dateStyle: "short" }).format(now);

let reported = false;
/**
 * Without a count, searches go on: unlike road times there is no estimate to
 * fall back on, and a missed migration would stop every plan. Said out loud,
 * once per server, because the limit is not kept meanwhile.
 */
function notCounted(e: unknown) {
  console.error("[google-places] could not count searches, the daily limit is not kept", e instanceof Error ? e.message : e);
  if (reported) return;
  reported = true;
  reportError(e, { area: "place-budget" });
}

/** Counts one search. False: the day's limit is reached, so don't ask Google. */
export async function takePlaceSearch(): Promise<boolean> {
  if (!supabaseEnv().secretKey) return true; // local development without a database
  try {
    const { data, error } = await createSystemClient()
      .rpc("take_map_requests", { p_service: SERVICE, p_wanted: 1, p_limit: placeSearchesADay() })
      .abortSignal(AbortSignal.timeout(5_000));
    if (error) throw new Error(error.message);
    if (typeof data !== "number") throw new Error("no count");
    if (data < 1) console.warn("[google-places] daily limit reached");
    return data > 0;
  } catch (e) {
    notCounted(e);
    return true;
  }
}

/** How many of today's searches are left. */
export async function placeSearchesLeft(): Promise<{ left: number; limit: number }> {
  const limit = placeSearchesADay();
  if (!supabaseEnv().secretKey) return { left: limit, limit };
  try {
    const { data, error } = await createSystemClient()
      .from("map_usage")
      .select("used")
      .eq("service", SERVICE)
      .eq("day", pacificDay())
      .abortSignal(AbortSignal.timeout(5_000))
      .maybeSingle();
    if (error) throw new Error(error.message);
    return { left: Math.max(0, limit - ((data as { used: number } | null)?.used ?? 0)), limit };
  } catch (e) {
    notCounted(e);
    return { left: limit, limit };
  }
}
