"use server";

import { redirect } from "next/navigation";
import { signInUrl } from "@/lib/auth/next-path";
import { TripPreferences, tripLegs } from "@/lib/domain/schemas";
import { durableJobsEnabled, enqueue } from "@/lib/jobs/queue";
import { MAX_TRIP_DAYS, QuotaExceededError } from "@/lib/quota/quota";
import { isCovered, notCoveredMessage } from "@/lib/maps/coverage";
import { findProvider, liveProviders } from "@/lib/maps/registry";
import { roomForNewPlan, SEARCH_LIMIT } from "@/lib/maps/search-limit";
import { currentUserId } from "@/lib/session/user";
import { supabaseEnv } from "@/lib/supabase/env";
import { groupStore, requestStores } from "@/lib/store";
import { progressAt } from "@/lib/trips/progress";

export type CreateTripState = { error?: string; fieldErrors?: Record<string, string[]> };

/**
 * Called only after the traveller taps Confirm on the cost sheet.
 * Order matters: validate, reserve quota in the store, then queue the job,
 * so the counter the user saw and the bill always match.
 */
export async function createTrip(input: unknown): Promise<CreateTripState> {
  const started = await startTrip(input);
  if (!("tripId" in started)) return started;
  redirect(`/trips/${started.tripId}`);
}

/**
 * Plans a failed trip again with the same details, after the cost sheet (its
 * plan was given back when it failed). It is a new trip with a new id, so a
 * late answer from the old job can't touch it. The failed one is removed,
 * unless friends have joined it.
 */
export async function retryTrip(tripId: string): Promise<CreateTripState> {
  const userId = await currentUserId();
  if (!userId) redirect(signInUrl(`/trips/${tripId}`));
  const { trips } = await requestStores();
  const trip = await trips.get(tripId);
  if (!trip || trip.ownerId !== userId || trip.status !== "failed") return { error: "This trip can't be planned again. Reload the page to see where it is." };
  const started = await startTrip(trip.preferences);
  if (!("tripId" in started)) return started;
  // Not knowing who joined counts as someone having joined.
  const alone = await (await groupStore()).members(tripId).then((m) => m.length <= 1, () => false);
  if (alone) await trips.delete(tripId).catch((e) => console.error(`[retry ${tripId}] old trip not removed`, e));
  redirect(`/trips/${started.tripId}`);
}

async function startTrip(input: unknown): Promise<CreateTripState | { tripId: string }> {
  const parsed = TripPreferences.safeParse(input);
  if (!parsed.success) {
    const fieldErrors: Record<string, string[]> = {};
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0] ?? "form");
      (fieldErrors[key] ??= []).push(issue.message);
    }
    return { error: "Please check the highlighted fields.", fieldErrors };
  }

  // Refuse countries with no place source set up before any plan is reserved.
  const coverage = { liveProviders: liveProviders() };
  const uncovered = tripLegs(parsed.data).find((l) => !isCovered(l.country, coverage));
  if (uncovered) {
    return { error: notCoveredMessage(uncovered.city), fieldErrors: { city: ["Not available yet"] } };
  }

  const env = supabaseEnv();
  if (env.enabled && !env.secretKey) {
    // Plans are written by a background job, which needs the server-only key.
    return { error: "Jom is not fully set up yet (SUPABASE_SECRET_KEY is missing)." };
  }

  const userId = await currentUserId();
  if (!userId) redirect(signInUrl("/trips/new"));
  const tripId = crypto.randomUUID();
  const { trips, quota } = await requestStores();
  const { tier } = await quota.snapshot(userId);
  if (parsed.data.days > MAX_TRIP_DAYS[tier]) {
    return { error: `${tier === "free" ? "The free plan" : "Your plan"} covers trips of up to ${MAX_TRIP_DAYS[tier]} days.`, fieldErrors: { days: ["Too long"] } };
  }
  // Checked before the plan is reserved, so a refused trip costs nothing. Only Google has a limit: China is never held up.
  const room = await Promise.all([...new Set(tripLegs(parsed.data).map((l) => l.country))].map((c) => roomForNewPlan(findProvider(c))));
  if (room.includes(false)) return { error: `${SEARCH_LIMIT}, so it can't start a new plan. Please try again tomorrow. This didn't use a plan.` };
  try {
    await quota.reserve(userId, "generate_plan", tripId);
  } catch (e) {
    if (e instanceof QuotaExceededError) return { error: "You have used all your free plans this month." };
    throw e;
  }

  await trips.create({
    id: tripId,
    ownerId: userId,
    createdAt: new Date().toISOString(),
    status: "generating",
    preferences: parsed.data,
    plan: null,
    error: null,
    usage: null,
    versions: [],
    edit: null,
    progress: progressAt("queued", durableJobsEnabled() ? "durable" : "in-process"),
  });
  await enqueue("generate-plan", { tripId });
  return { tripId };
}

/**
 * Deletes one of the viewer's trips. The plan it used is not refunded: the
 * usage ledger keeps its row (Chew's rule), so deleting cannot be used to
 * get plans back. Row-level security also limits deletes to the owner.
 */
export async function deleteTrip(tripId: string): Promise<void> {
  const userId = await currentUserId();
  if (!userId) redirect(signInUrl("/trips"));
  const { trips } = await requestStores();
  const trip = await trips.get(tripId);
  if (trip && trip.ownerId === userId) await trips.delete(tripId);
  redirect("/trips");
}
