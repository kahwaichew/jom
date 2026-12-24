import "server-only";
import { notFound } from "next/navigation";
import type { Role } from "@/lib/groups/types";
import { currentUserId } from "@/lib/session/user";
import { settleStalled } from "./stalled";
import { chatStore, groupStore, requestStores } from "@/lib/store";

/**
 * Loads a trip the viewer owns or has joined, or 404s. With Supabase, row-level
 * security enforces the same rule. Only the owner may change the plan (ADR 0024).
 */
export async function loadTrip(id: string) {
  const userId = await currentUserId();
  if (!userId) notFound();
  const trip = await (await requestStores()).trips.get(id);
  if (!trip) notFound();
  const role: Role | null = trip.ownerId === userId ? "owner" : await (await groupStore()).roleOf(id, userId);
  if (!role) notFound();
  return { trip: await settleStalled(trip), role, viewerId: userId };
}

/** New chat messages from others since the viewer last opened the trip's chat. */
export async function unreadFor(tripId: string, viewerId: string): Promise<number> {
  return (await (await chatStore()).unreadCounts(viewerId).catch(() => new Map<string, number>())).get(tripId) ?? 0;
}
