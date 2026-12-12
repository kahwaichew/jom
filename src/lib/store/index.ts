import "server-only";
import { memoryQuotaStore, type QuotaStore } from "@/lib/quota/quota";
import { SupabaseQuotaStore } from "@/lib/quota/supabase-quota";
import { isSupabaseEnabled } from "@/lib/supabase/env";
import { createRequestClient, createSystemClient } from "@/lib/supabase/server";
import { SupabaseTripRepository } from "./supabase-trips";
import { memoryTripRepository, type TripRepository } from "./trips";

export type Stores = { trips: TripRepository; quota: QuotaStore };

/** Stores acting as the signed-in user (row-level security applies). */
export async function requestStores(): Promise<Stores> {
  if (!isSupabaseEnabled()) return { trips: memoryTripRepository(), quota: memoryQuotaStore() };
  const db = await createRequestClient();
  return { trips: new SupabaseTripRepository(db), quota: new SupabaseQuotaStore(db) };
}

/** Stores for background jobs, which run without a user session. */
export function systemStores(): Stores {
  if (!isSupabaseEnabled()) return { trips: memoryTripRepository(), quota: memoryQuotaStore() };
  const db = createSystemClient();
  return { trips: new SupabaseTripRepository(db), quota: new SupabaseQuotaStore(db) };
}
