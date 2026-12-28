"use server";

import { refresh } from "next/cache";
import { BookedStay, EditRequest, type Trip, tripLegs } from "@/lib/domain/schemas";
import { enqueue } from "@/lib/jobs/queue";
import { getTripEditor } from "@/lib/llm/trip-editor";
import { resolveProvider } from "@/lib/maps/registry";
import { outOfSearches } from "@/lib/maps/search-limit";
import { locateHotel, stayNights } from "@/lib/planner/booked-stays";
import { EditError, editLimitReached, editScope, hotelNotFound, needsSearches, stayUnits } from "@/lib/planner/ai-edit";
import { type AiAction, confirmCopy, QuotaExceededError, refundUnits, remaining, reserveUnits } from "@/lib/quota/quota";
import { currentUserId } from "@/lib/session/user";
import { requestStores } from "@/lib/store";
import { supabaseEnv } from "@/lib/supabase/env";
import { reportError } from "@/lib/observability/report";

export type EditActionState = { error?: string };

/** Undo keeps this many earlier plans. */
const MAX_VERSIONS = 10;
/** A running edit older than this is treated as stuck, so a new one can start. */
const STUCK_MS = 5 * 60 * 1000;

async function ownTrip(tripId: string) {
  const userId = await currentUserId();
  if (!userId) return { error: "Please sign in again." } as const;
  const stores = await requestStores();
  const trip = await stores.trips.get(tripId);
  if (!trip || trip.ownerId !== userId) return { error: "Trip not found." } as const;
  if (trip.status !== "ready" || !trip.plan) return { error: "This trip has no plan to edit yet." } as const;
  return { userId, trip: trip as Trip & { plan: NonNullable<Trip["plan"]> }, ...stores };
}

/** Where a booked hotel is, and what adding it costs: 1 AI edit near Jom's suggested area, else 5. */
async function priceStay(trip: Trip & { plan: NonNullable<Trip["plan"]> }, stay: BookedStay) {
  const nights = stayNights(stay, trip.plan.days.map((d) => d.date));
  const legs = tripLegs(trip.preferences);
  const leg = legs.findLast((l) => l.firstDay <= (nights[0] ?? 1)) ?? legs[0];
  const provider = resolveProvider(leg.country);
  const at = await locateHotel(stay.name, leg, provider);
  if (!at) throw hotelNotFound(stay.name, provider);
  return stayUnits(trip.plan, stay, at);
}

export type StayQuote = { error?: string; units?: number; nearKm?: number | null; confirm?: { title: string; detail: string; allowed: boolean } };

/** Shown on the cost sheet before adding a hotel: finds it on the map and says what it costs. Free. */
export async function quoteStay(tripId: string, input: unknown): Promise<StayQuote> {
  const parsed = BookedStay.safeParse(input);
  if (!parsed.success) return { error: "Please enter the hotel's name and dates." };
  if (parsed.data.checkOut <= parsed.data.checkIn) return { error: "Check-out must be after check-in." };
  const own = await ownTrip(tripId);
  if ("error" in own) return own;
  try {
    editScope(own.trip.plan, { kind: "add_stay", stay: parsed.data });
    const { units, nearKm } = await priceStay(own.trip, parsed.data);
    return { units, nearKm, confirm: confirmCopy("add_stay", await own.quota.snapshot(own.userId), units) };
  } catch (e) {
    if (e instanceof EditError) return { error: e.message };
    throw e;
  }
}

const isRunning = (t: Trip) => t.edit?.status === "running" && Date.now() - Date.parse(t.edit.createdAt) < STUCK_MS;

/**
 * Starts an AI edit. Called only after the traveller confirms the cost sheet.
 * Order as for plans: validate, reserve 1 AI edit, save the edit, queue the job.
 */
export async function requestEdit(tripId: string, input: unknown): Promise<EditActionState> {
  const parsed = EditRequest.safeParse(input);
  if (!parsed.success) return { error: "Please write a bit more about what to change (3 to 300 characters)." };
  const own = await ownTrip(tripId);
  if ("error" in own) return own;
  const { userId, trip, trips, quota } = own;
  if (isRunning(trip)) return { error: "Jom is still working on your last edit." };
  if (trip.edit?.status === "ready") return { error: "Apply or discard the edit waiting for you first." };
  if (!getTripEditor()) return { error: "AI edits need Claude, which isn't connected right now." };
  const env = supabaseEnv();
  if (env.enabled && !env.secretKey) return { error: "Jom is not fully set up yet (SUPABASE_SECRET_KEY is missing)." };

  let days: number[];
  let units = 1;
  try {
    days = editScope(trip.plan, parsed.data);
    if (needsSearches(parsed.data) && (await outOfSearches(resolveProvider(trip.preferences.country)))) throw editLimitReached();
    if (parsed.data.kind === "add_stay") units = (await priceStay(trip, parsed.data.stay)).units;
  } catch (e) {
    if (e instanceof EditError) return { error: e.message };
    throw e;
  }
  const editId = crypto.randomUUID();
  const action: AiAction = parsed.data.kind === "add_stay" ? "add_stay" : "edit_plan";
  const tooFew = { error: units > 1 ? `This uses ${units} AI edits, and you don't have that many left this month.` : "You have used all your AI edits this month." };
  if (remaining(await quota.snapshot(userId), "aiEdits") < units) return tooFew;
  try {
    await reserveUnits(quota, userId, action, editId, units);
  } catch (e) {
    if (e instanceof QuotaExceededError) return tooFew;
    throw e;
  }
  try {
    await trips.update(tripId, {
      edit: { id: editId, status: "running", request: parsed.data, days, units, createdAt: new Date().toISOString(), changes: [], summary: "" },
    });
  } catch (e) {
    // For example, the AI edits migration has not been run yet: give the edit back.
    await refundUnits(quota, userId, editId, units).catch(() => {});
    console.error("[edit] could not start", e);
    reportError(e, { area: "start-edit", ids: { tripId, editId } });
    return { error: "Jom couldn't start this edit, so it was not counted. Please try again later." };
  }
  await enqueue("edit-plan", { tripId, editId });
  refresh();
  return {};
}

/** Uses the proposed plan; the old one goes to the Undo list. */
export async function applyEdit(tripId: string, editId: string): Promise<EditActionState> {
  const own = await ownTrip(tripId);
  if ("error" in own) return own;
  const { trip, trips } = own;
  if (trip.edit?.id !== editId || trip.edit.status !== "ready" || !trip.edit.proposal) return { error: "That edit is no longer waiting." };
  await trips.update(tripId, {
    plan: trip.edit.proposal,
    versions: [trip.plan, ...trip.versions].slice(0, MAX_VERSIONS),
    edit: null,
  });
  refresh();
  return {};
}

/** Throws the proposal away, or clears a failed edit. The AI edit stays used (Chew's rule); failed ones were refunded already. */
export async function discardEdit(tripId: string, editId: string): Promise<EditActionState> {
  const own = await ownTrip(tripId);
  if ("error" in own) return own;
  const { trip, trips } = own;
  if (trip.edit?.id !== editId) return {};
  if (isRunning(trip)) return { error: "Jom is still working on this edit." };
  await trips.update(tripId, { edit: null });
  refresh();
  return {};
}

/** Goes back to the plan before the last applied edit. Free. */
export async function undoEdit(tripId: string): Promise<EditActionState> {
  const own = await ownTrip(tripId);
  if ("error" in own) return own;
  const { trip, trips } = own;
  if (isRunning(trip) || trip.edit?.status === "ready") return { error: "Finish the edit in progress first." };
  const [previous, ...rest] = trip.versions;
  if (!previous) return { error: "Nothing to undo." };
  await trips.update(tripId, { plan: previous, versions: rest, edit: null });
  refresh();
  return {};
}

/** Pins or unpins a stop so AI edits leave it alone. Free. Sets the state given, so a double tap can't flip it back. */
export async function toggleKeep(tripId: string, stopId: string, kept: boolean): Promise<EditActionState> {
  const own = await ownTrip(tripId);
  if ("error" in own) return own;
  const { trip, trips } = own;
  if (isRunning(trip)) return { error: "Wait for the edit in progress to finish." };
  let found = false;
  const days = trip.plan.days.map((d) => ({
    ...d,
    stops: d.stops.map((s) => {
      if (s.id !== stopId) return s;
      found = true;
      return { ...s, kept: kept || undefined };
    }),
  }));
  if (!found) return { error: "That stop is no longer in the plan." };
  await trips.update(tripId, { plan: { ...trip.plan, days } });
  refresh();
  return {};
}
