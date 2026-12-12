"use server";

import { redirect } from "next/navigation";
import { TripPreferences } from "@/lib/domain/schemas";
import { enqueue } from "@/lib/jobs/queue";
import { getQuotaStore, QuotaExceededError } from "@/lib/quota/quota";
import { ensureUserId } from "@/lib/session/user";
import { getTripRepository } from "@/lib/store/trips";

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

  const userId = await ensureUserId();
  const tripId = crypto.randomUUID();
  try {
    await getQuotaStore().reserve(userId, "generate_plan", tripId);
  } catch (e) {
    if (e instanceof QuotaExceededError) return { error: "You have used all your free plans this month." };
    throw e;
  }

  await getTripRepository().create({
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
