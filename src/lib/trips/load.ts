import "server-only";
import { notFound } from "next/navigation";
import { currentUserId } from "@/lib/session/user";
import { getTripRepository } from "@/lib/store/trips";

/** Loads a trip the current viewer owns, or 404s. Row-level security does this in Postgres later. */
export async function loadOwnTrip(id: string) {
  const [userId, trip] = await Promise.all([currentUserId(), getTripRepository().get(id)]);
  if (!trip || !userId || trip.ownerId !== userId) notFound();
  return trip;
}
