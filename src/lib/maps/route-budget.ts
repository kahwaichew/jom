import "server-only";
import { createSystemClient } from "@/lib/supabase/server";

/**
 * Google route requests Jom may make a day, for the whole app. 10,000 a month
 * are free, which is 322 a day; the rest is margin (ADR 0040).
 */
export const GOOGLE_ROUTES_A_DAY = 300;

/** How many of the wanted requests may be made now; they count as used. */
export type TakeRequests = (wanted: number) => Promise<number>;

/**
 * Counts in the database, so the limit holds across every server Jom runs on.
 * When the count can't be read (no database, migration not run), the answer is
 * 0: estimates are better than an unexpected bill.
 */
export const takeGoogleRoutes: TakeRequests = async (wanted) => {
  try {
    const { data, error } = await createSystemClient()
      .rpc("take_map_requests", { p_service: "google-routes", p_wanted: wanted, p_limit: GOOGLE_ROUTES_A_DAY })
      .abortSignal(AbortSignal.timeout(5_000));
    if (error) throw new Error(error.message);
    if (typeof data !== "number") throw new Error("no count");
    if (data < wanted) console.warn(`[google-routes] daily limit reached: ${data} of ${wanted} legs get real times`);
    return data;
  } catch (e) {
    console.error("[google-routes] could not count requests, using estimates", e instanceof Error ? e.message : e);
    return 0;
  }
};
