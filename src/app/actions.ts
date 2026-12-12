"use server";

import { redirect } from "next/navigation";
import { TripPreferences } from "@/lib/domain/schemas";
import { enqueue } from "@/lib/jobs/queue";
import { QuotaExceededError } from "@/lib/quota/quota";
import { ensureUserId } from "@/lib/session/user";
import { supabaseEnv } from "@/lib/supabase/env";
import { requestStores } from "@/lib/store";

export type CreateTripState = { error?: string; fieldErrors?: Record<string, string[]> };

/**
 * Called only after the traveller taps Confirm on the cost sheet.
 * Order matters: validate, reserve quota in the store, then queue the job,
 * so the counter the user saw and the bill always match.
 */
export async function createTrip(input: unknown): Promise<CreateTripState> {
  const parsed = TripPreferences.safeParse(input);
  if (!parsed.success) {
    const fieldErrors: Record<string, string[]> = {};
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0] ?? "form");
      (fieldErrors[key] ??= []).push(issue.message);
    }
    return { error: "Please check the highlighted fields.", fieldErrors };
  }

  const env = supabaseEnv();
  if (env.enabled && !env.secretKey) {
    // Plans are written by a background job, which needs the server-only key.
    return { error: "Jom is not fully set up yet (SUPABASE_SECRET_KEY is missing)." };
  }

  let userId: string;
  try {
    userId = await ensureUserId();
  } catch (e) {
    console.error("[createTrip] could not start a session", e);
    return { error: "We could not start your session. Please try again in a moment." };
  }
  const tripId = crypto.randomUUID();
  const { trips, quota } = await requestStores();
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
  });
  enqueue("generate-plan", { tripId });
  redirect(`/trips/${tripId}`);
}
