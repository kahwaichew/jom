"use server";

import { resolveDestination, suggestDestinations, type Destination, type DestinationSuggestion } from "@/lib/maps/destinations";
import { currentUserId } from "@/lib/session/user";

/** Signed-in travellers only, so nobody else can spend the map key. */
async function signedIn() {
  return Boolean(await currentUserId());
}

export async function searchDestinations(query: string, sessionToken: string): Promise<DestinationSuggestion[]> {
  if (typeof query !== "string" || typeof sessionToken !== "string" || query.length > 80) return [];
  if (!(await signedIn())) return [];
  return suggestDestinations(query, sessionToken.slice(0, 64)).catch((e: unknown) => {
    console.error("[destinations] search failed", e instanceof Error ? e.message : e);
    return [];
  });
}

export async function chooseDestination(id: string, sessionToken: string): Promise<Destination | null> {
  if (typeof id !== "string" || typeof sessionToken !== "string" || id.length > 300) return null;
  if (!(await signedIn())) return null;
  return resolveDestination(id, sessionToken.slice(0, 64)).catch(() => null);
}
