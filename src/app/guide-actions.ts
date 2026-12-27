"use server";

import { revalidatePath } from "next/cache";
import { flightOrigin } from "@/lib/guide/model";
import { findBackground } from "@/lib/guide/photos";
import { GUIDE_NOT_SET_UP, GuideLang } from "@/lib/guide/types";
import { getGuideWriter, guidePlaces } from "@/lib/guide/writer";
import { reportError } from "@/lib/observability/report";
import { QuotaExceededError } from "@/lib/quota/quota";
import { currentUserId } from "@/lib/session/user";
import { guideStore, requestStores, systemStores } from "@/lib/store";

type Result = { ok: true } | { ok: false; error: string };

/**
 * Writes (or rewrites) a trip's guide in one language. Uses 1 AI edit, after the
 * cost sheet; given back when nothing was saved. Owner only, like other AI edits.
 */
export async function writeGuide(tripId: string, lang: string, from: string): Promise<Result> {
  const userId = await currentUserId();
  if (!userId) return { ok: false, error: "Please sign in again." };
  const language = GuideLang.safeParse(lang);
  if (!language.success) return { ok: false, error: "Pick a language for the guide." };
  const { trips, quota } = await requestStores();
  const trip = await trips.get(tripId);
  if (!trip || trip.ownerId !== userId) return { ok: false, error: "Only the trip's owner can write the guide." };
  if (trip.status !== "ready" || !trip.plan) return { ok: false, error: "The plan isn't ready yet." };
  const writer = getGuideWriter();
  if (!writer) return { ok: false, error: "Writing the guide needs Claude, which isn't connected right now." };
  const store = await guideStore();
  // Checked before anything is spent: without the table the text could not be kept.
  if ((await store.all(tripId)) === null) return { ok: false, error: GUIDE_NOT_SET_UP };

  const ref = `guide-${crypto.randomUUID()}`;
  try {
    await quota.reserve(userId, "write_guide", ref);
  } catch (e) {
    if (e instanceof QuotaExceededError) return { ok: false, error: "You have no AI edits left this month." };
    reportError(e, { area: "guide-reserve", ids: { trip: tripId } });
    return { ok: false, error: "That didn't go through. Please try again." };
  }
  const system = systemStores().quota;
  try {
    const background = await findBackground(guidePlaces(trip));
    const { text, usage } = await writer.write(trip, language.data, flightOrigin(trip) || String(from).trim().slice(0, 60), background);
    await system.record(userId, ref, usage).catch((e: Error) => console.error("[guide] usage log failed", e.message));
    await store.save(tripId, language.data, text);
  } catch (e) {
    await system.refund(userId, ref).catch((err: Error) => console.error("[guide] refund failed", err.message));
    console.error("[guide]", e instanceof Error ? e.message : e);
    reportError(e, { area: "guide-write", ids: { trip: tripId } });
    return { ok: false, error: "Jom couldn't write the guide just now. Please try again. This wasn't counted." };
  }
  revalidatePath(`/trips/${tripId}/guide`);
  return { ok: true };
}
