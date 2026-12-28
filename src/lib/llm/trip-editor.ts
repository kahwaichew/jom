import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import type { BookedStay, InsideStep, Ticket, TripPreferences } from "@/lib/domain/schemas";
import { costUsd } from "./pricing";
import { jsonFormat, readJson } from "./structured";
import { PLANNING_SKILL, type PlannerPlace, TripPlannerOutput } from "./trip-planner";
import type { LlmUsage } from "./types";

/** A stop of the current plan as Claude sees it. */
export type EditorStop = {
  placeId: string;
  name: string;
  category: string;
  kind: "visit" | "meal" | "stay";
  stayAction?: "check_in" | "check_out";
  start: string;
  end: string;
  travelMin?: number;
  travelMode?: string;
  note?: string;
  dishes?: string[];
  inside?: InsideStep[];
  /** Pinned by the traveller: must stay, at the same time. */
  kept?: boolean;
  saved?: boolean;
  visitMin?: number;
  length?: string;
};

export type TripEditorInput = {
  prefs: Omit<TripPreferences, "legs" | "bookedStays" | "tickets">;
  /** What the traveller asked for, in plain words. */
  request: string;
  /** The only days that may change. */
  editableDays: number[];
  /** The whole current plan, so Claude knows what is already used on other days. */
  plan: { day: number; date: string; weekday: string; city: string; theme: string; notes: string[]; stops: EditorStop[] }[];
  stays: { areaName: string; days: number[]; booked?: boolean }[];
  bookedStays: BookedStay[];
  /** A hotel the traveller just booked, with where it is: the reason for this edit. */
  newStay?: { name: string; checkIn: string; checkOut: string; lat: number; lng: number; nights: number[] };
  tickets: Ticket[];
  /** Real places not in the plan yet that may be added: famous spots, day trips and places to eat nearby. */
  places: PlannerPlace[];
};

// An edit rewrites the day's notes, so a reason for no dinner goes straight there.
const PlannedDay = TripPlannerOutput.shape.days.element.omit({ noDinner: true, freeTime: true });

export const TripEditorOutput = z.object({
  days: z.array(PlannedDay).describe("Every editable day, rewritten in full (unchanged stops included), in order. No other days."),
  changes: z
    .array(
      z.object({
        day: z.number().int(),
        change: z.enum(["added", "removed", "moved", "replaced", "retimed"]),
        name: z.string().describe("The place's name"),
        reason: z.string().describe("One short sentence on why, at most 120 characters"),
      }),
    )
    .describe("Each change you made, in day order. Empty if the plan already does what was asked."),
  summary: z.string().describe("One or two sentences for the traveller on what changed, or why nothing needed to change"),
});
export type TripEditorOutput = z.infer<typeof TripEditorOutput>;

export interface TripEditor {
  readonly name: string;
  edit(input: TripEditorInput): Promise<{ output: TripEditorOutput; usage: LlmUsage }>;
}

/** How Claude edits a plan, on top of the planning skill. Stable for prompt caching. */
export const EDITING_SKILL = `${PLANNING_SKILL}

You are now EDITING an existing plan, not planning from scratch. You receive the current plan, the traveller's request, the days you may change (editableDays) and extra real places (places) you may add.

Editing rules:
- Do what the traveller asked, and only that. Change as little as possible: keep every stop that the request does not need you to change, with its time, unless the day's route or times must shift to fit the change.
- Return every day in editableDays, in full, and no other day. Never change a day that is not editable.
- A stop with kept true is pinned by the traveller: keep it on its day at the same time.
- Never remove a saved stop (saved true) unless the request names it.
- To add a place, use a place from the current plan (when moving between days) or from places, with its id. You may also name a real, well-known place you are confident exists, with an empty placeId; Jom looks it up on Google Maps and drops it if it is not found.
- Use each place at most once in the whole trip: a place already used on a day you cannot edit cannot be added.
- After the change, each day must still be a sensible route with real travel times, open at those times, with meals at meal times and the traveller's pace, as in planning.
- Keep the inside steps of a visit you do not change. When its times change, fit its steps to the new times. If the traveller asks for more detail about a place, write or improve its inside steps.
- If a changed day ends up without dinner, say why in its notes.
- List every change with a short reason the traveller will understand (for example "closer to your other stops", "the cable car queue is shorter in the morning"). If the plan already does what was asked, return the days unchanged, no changes, and say why in the summary.`;

export class AnthropicTripEditor implements TripEditor {
  readonly name: string;
  private readonly client: Anthropic;

  constructor(
    apiKey: string,
    private readonly model: string = "claude-sonnet-5-5",
    private readonly effort: "low" | "medium" | "high" = "low",
    client?: Anthropic,
  ) {
    this.client = client ?? new Anthropic({ apiKey });
    this.name = `anthropic:${model}`;
  }

  async edit(input: TripEditorInput) {
    const stream = this.client.messages.stream({
      model: this.model,
      max_tokens: 64000,
      cache_control: { type: "ephemeral" },
      system: EDITING_SKILL,
      output_config: { effort: this.effort, format: jsonFormat(TripEditorOutput) },
      messages: [{ role: "user", content: JSON.stringify(input) }],
    });
    const response = await stream.finalMessage();
    const output = readJson(response, TripEditorOutput, {
      refusal: "The model declined this edit.",
      cutOff: "The edit was cut off",
      mismatch: "The model returned an edit that did not match the schema.",
    });
    return {
      output,
      usage: {
        model: this.model,
        inputTokens: response.usage.input_tokens + (response.usage.cache_read_input_tokens ?? 0),
        outputTokens: response.usage.output_tokens,
        costUsd: costUsd(this.model, response.usage),
      },
    };
  }
}

/**
 * A stand-in for local demos without a key (JOM_DEMO_EDITS=1): removes the
 * named stop for "Remove", adds check-in and check-out stops for a new hotel,
 * otherwise gives the named (or first) stop 30 more minutes and pushes the
 * rest of the day back.
 */
export class DemoTripEditor implements TripEditor {
  readonly name = "demo";
  async edit(input: TripEditorInput) {
    const named = input.request.match(/"([^"]+)"/)?.[1];
    const removing = input.request.startsWith("Remove");
    const addingId = input.request.startsWith("Add ") ? input.request.match(/placeId (\S+?),/)?.[1] : undefined;
    const adding = addingId ? input.places.find((p) => p.id === addingId) : undefined;
    const hotel = input.newStay;
    const changes: TripEditorOutput["changes"] = [];
    const toDraft = (s: EditorStop, start = s.start, end = s.end): DraftStop => ({
      placeId: s.placeId, name: s.name, category: s.category as DraftStop["category"], kind: s.kind, stayAction: s.stayAction ?? "none", start, end,
      travelMin: s.travelMin ?? 0, travelMode: (s.travelMode ?? "walk") as DraftStop["travelMode"], note: s.note ?? "", dishes: s.dishes ?? [], inside: s.inside ?? [],
    });
    const days = input.plan
      .filter((d) => input.editableDays.includes(d.day))
      .map((d) => {
        let stops: DraftStop[];
        if (hotel) {
          stops = d.stops.map((s) => toDraft(s));
          const stay = (stayAction: "check_in" | "check_out", start: string, end: string): DraftStop => ({
            placeId: "", name: hotel.name, category: "sight", kind: "stay", stayAction, start, end, travelMin: 15, travelMode: "taxi",
            note: stayAction === "check_in" ? "Check in and drop your bags." : "Check out and leave your bags at the front desk if needed.", dishes: [], inside: [],
          });
          if (d.date === hotel.checkIn) {
            stops.push(stay("check_in", "15:00", "15:30"));
            changes.push({ day: d.day, change: "added", name: `${hotel.name} check-in`, reason: "Your hotel is now part of the day." });
          }
          if (d.date === hotel.checkOut) {
            stops.unshift(stay("check_out", "08:30", "09:00"));
            changes.push({ day: d.day, change: "added", name: `${hotel.name} check-out`, reason: "Check out before the day starts." });
          }
          stops.sort((a, b) => a.start.localeCompare(b.start));
        } else if (adding) {
          stops = d.stops.map((s) => toDraft(s));
          if (d.day === input.editableDays[0]) {
            const last = stops.filter((s) => s.kind !== "stay").at(-1)?.end ?? "17:00";
            stops.push({
              placeId: adding.id, name: adding.name, category: adding.category as DraftStop["category"], kind: "visit", stayAction: "none",
              start: addMin(last, 20), end: addMin(last, 80), travelMin: 20, travelMode: "transit", note: "You picked this one.", dishes: [], inside: [],
            });
            changes.push({ day: d.day, change: "added", name: adding.name, reason: "Added at the end of the day, after your last stop." });
          }
        } else {
          let shift = 0;
          const target = d.stops.find((s) => s.name === named) ?? d.stops.find((s) => !s.kept);
          stops = d.stops.flatMap((s) => {
            if (s === target && removing) {
              changes.push({ day: d.day, change: "removed", name: s.name, reason: "You asked to take it off." });
              return [];
            }
            const start = addMin(s.start, shift);
            if (s === target) shift += 30;
            const end = addMin(s.end, shift);
            if (s === target) changes.push({ day: d.day, change: "retimed", name: s.name, reason: "30 more minutes here; later stops start a bit later." });
            return [toDraft(s, start, end)];
          });
        }
        return { day: d.day, theme: d.theme, city: d.city, notes: d.notes, stops, returnMin: 20, returnMode: "taxi" as const };
      });
    const summary = hotel
      ? `Added ${hotel.name}: check-in and check-out are in your days now.`
      : adding
        ? `Added ${adding.name} to Day ${input.editableDays[0]}.`
      : removing
        ? `Took ${named} off and kept the rest of the day as it was.`
        : "Gave you more time and moved the rest of the day back.";
    return { output: { days, changes, summary }, usage: { model: "demo", inputTokens: 0, outputTokens: 0, costUsd: 0 } };
  }
}
type DraftStop = TripEditorOutput["days"][number]["stops"][number];
const addMin = (t: string, n: number) => {
  const [h, m] = t.split(":").map(Number);
  const total = Math.min(23 * 60 + 59, h * 60 + m + n);
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
};

/** Sonnet 5.5 at low effort by default (JOM_EDIT_MODEL and JOM_EDIT_EFFORT override). None without a key. */
export function getTripEditor(env: Partial<Record<string, string | undefined>> = process.env): TripEditor | null {
  if (env.JOM_DEMO_EDITS === "1" && !env.ANTHROPIC_API_KEY) return new DemoTripEditor();
  if (!env.ANTHROPIC_API_KEY || env.JOM_USE_MOCK_LLM === "1") return null;
  const effort = (["low", "medium", "high"] as const).find((e) => e === env.JOM_EDIT_EFFORT) ?? "low";
  return new AnthropicTripEditor(env.ANTHROPIC_API_KEY, env.JOM_EDIT_MODEL || "claude-sonnet-5-5", effort);
}
