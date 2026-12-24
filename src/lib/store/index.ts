import "server-only";
import { memoryQuotaStore, type QuotaStore } from "@/lib/quota/quota";
import { SupabaseQuotaStore } from "@/lib/quota/supabase-quota";
import { isSupabaseEnabled, supabaseEnv } from "@/lib/supabase/env";
import { createRequestClient, createSystemClient } from "@/lib/supabase/server";
import { memoryCityPoolStore, SupabaseCityPoolStore, type CityPoolStore } from "@/lib/spots/store";
import { SupabaseTripRepository } from "./supabase-trips";
import { memoryTripRepository, type TripRepository } from "./trips";
import { memorySavedStore, type SavedStore, SupabaseSavedStore } from "@/lib/saved/store";
import { type GroupStore, MemoryGroupStore, SupabaseGroupStore } from "@/lib/groups/store";
import { type ChatStore, MemoryChatStore, SupabaseChatStore } from "@/lib/groups/chat";
import { MemoryPollStore, type PollStore, SupabasePollStore } from "@/lib/groups/polls";
import { type BillStore, MemoryBillStore, SupabaseBillStore } from "@/lib/bills/store";
import { type GuideStore, MemoryGuideStore, SupabaseGuideStore } from "@/lib/guide/store";
import { MemoryPublicPlanStore, type PublicPlanStore, SupabasePublicPlanStore } from "@/lib/public/store";
import { type PushStore, pushStoreFor } from "@/lib/notify/push";

export type Stores = { trips: TripRepository; quota: QuotaStore };

/** Stores acting as the signed-in user (row-level security applies). */
export async function requestStores(): Promise<Stores> {
  if (!isSupabaseEnabled()) return { trips: memoryTripRepository(), quota: memoryQuotaStore() };
  const db = await createRequestClient();
  // Limits are read with the secret key (scoped to this user's id in code).
  const limitsDb = supabaseEnv().secretKey ? createSystemClient() : db;
  return { trips: new SupabaseTripRepository(db), quota: new SupabaseQuotaStore(db, limitsDb) };
}

/** Stores for background jobs, which run without a user session. */
export function systemStores(): Stores {
  if (!isSupabaseEnabled()) return { trips: memoryTripRepository(), quota: memoryQuotaStore() };
  const db = createSystemClient();
  return { trips: new SupabaseTripRepository(db), quota: new SupabaseQuotaStore(db) };
}

/**
 * City pools are shared by every user and readable only with the secret key.
 * Pages check the trip belongs to the viewer before reading its city's pool.
 */
export function cityPoolStore(): CityPoolStore {
  if (!isSupabaseEnabled()) return memoryCityPoolStore();
  return new SupabaseCityPoolStore(createSystemClient());
}

/** Saved places as the signed-in user; the shared extraction cache is written with the secret key. */
export async function savedStore(): Promise<SavedStore> {
  if (!isSupabaseEnabled()) return memorySavedStore();
  const db = await createRequestClient();
  return new SupabaseSavedStore(db, supabaseEnv().secretKey ? createSystemClient() : undefined);
}

/** Saved places for background jobs (planning), which filter by owner in code. */
export function systemSavedStore(): SavedStore {
  if (!isSupabaseEnabled()) return memorySavedStore();
  return new SupabaseSavedStore(createSystemClient());
}

/** Trip groups as the signed-in user (row-level security decides who sees what). */
export async function groupStore(): Promise<GroupStore> {
  if (!isSupabaseEnabled()) return memoryGroupStore();
  return new SupabaseGroupStore(await createRequestClient());
}

// Survive dev hot reloads: keep one demo group store on globalThis.
const g = globalThis as unknown as { __jomGroups?: MemoryGroupStore; __jomChat?: MemoryChatStore; __jomPolls?: MemoryPollStore; __jomBills?: MemoryBillStore; __jomGuides?: MemoryGuideStore; __jomPublic?: MemoryPublicPlanStore };
export function memoryGroupStore(): MemoryGroupStore {
  g.__jomGroups ??= new MemoryGroupStore(
    (id) => memoryTripRepository().get(id),
    (tripId, line) => memoryChatStore().system(tripId, line),
  );
  return g.__jomGroups;
}
export function memoryChatStore(): MemoryChatStore {
  g.__jomChat ??= new MemoryChatStore();
  return g.__jomChat;
}

/** Group chat as the signed-in user (members only, by row-level security). */
export async function chatStore(): Promise<ChatStore> {
  if (!isSupabaseEnabled()) return memoryChatStore();
  return new SupabaseChatStore(await createRequestClient());
}

export function memoryPollStore(): MemoryPollStore {
  g.__jomPolls ??= new MemoryPollStore(
    (tripId, authorId, pollId) => memoryChatStore().poll(tripId, authorId, pollId),
    async (tripId) => (await memoryTripRepository().get(tripId))?.ownerId ?? null,
  );
  return g.__jomPolls;
}

/** Polls as the signed-in user (members only; writes go through database functions). */
export async function pollStore(): Promise<PollStore> {
  if (!isSupabaseEnabled()) return memoryPollStore();
  return new SupabasePollStore(await createRequestClient());
}

export function memoryBillStore(): MemoryBillStore {
  g.__jomBills ??= new MemoryBillStore((tripId) => memoryGroupStore().members(tripId));
  return g.__jomBills;
}

/** The trip's shared bill as the signed-in user (members only; writes go through database functions). */
export async function billStore(): Promise<BillStore> {
  if (!isSupabaseEnabled()) return memoryBillStore();
  return new SupabaseBillStore(await createRequestClient());
}

/** Travel guide text as the signed-in user (members read, the owner writes). */
export async function guideStore(): Promise<GuideStore> {
  if (!isSupabaseEnabled()) return (g.__jomGuides ??= new MemoryGuideStore());
  return new SupabaseGuideStore(await createRequestClient());
}

/** Devices with notifications on (own rows as the user; trip mates' with the secret key, to send). */
export async function pushStore(): Promise<PushStore> {
  return pushStoreFor(createRequestClient);
}

export function memoryPublicPlanStore(): MemoryPublicPlanStore {
  g.__jomPublic ??= new MemoryPublicPlanStore(
    async (tripId) => Boolean(await memoryTripRepository().get(tripId)),
    async (userId) => (await memoryGroupStore().displayName(userId)) ?? "Demo traveller",
  );
  return g.__jomPublic;
}

/** Public plans as the visitor, signed in or not (row-level security decides). Views are counted with the secret key. */
export async function publicPlanStore(): Promise<PublicPlanStore> {
  if (!isSupabaseEnabled()) return memoryPublicPlanStore();
  return new SupabasePublicPlanStore(await createRequestClient(), supabaseEnv().secretKey ? createSystemClient() : undefined);
}
