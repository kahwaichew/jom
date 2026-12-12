import "server-only";
import { notFound } from "next/navigation";
import { currentUserId } from "@/lib/session/user";
import { requestStores } from "@/lib/store";

/** Loads a trip the current viewer owns, or 404s. With Supabase, row-level security enforces the same rule. */
export async function loadOwnTrip(id: string) {
  const userId = await currentUserId();
  if (!userId) notFound();
  const trip = await (await requestStores()).trips.get(id);
  if (!trip || trip.ownerId !== userId) notFound();
  return trip;
}
