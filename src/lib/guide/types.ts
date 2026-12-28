import { z } from "zod";
import type { Plan } from "@/lib/domain/schemas";

/** Languages a guide can be written in (ADR 0030). To add one: here, its labels in labels.ts, and its font in fonts.ts. */
export const GuideLang = z.enum(["en", "zh-Hans"]);
export type GuideLang = z.infer<typeof GuideLang>;
export const GUIDE_LANGS: { id: GuideLang; label: string; english: string }[] = [
  { id: "en", label: "English", english: "English" },
  { id: "zh-Hans", label: "简体中文", english: "Simplified Chinese" },
];

export const PREP_TOPICS = ["entry", "time", "power", "money", "network", "weather", "health", "transport"] as const;
export const PrepTopic = z.enum(PREP_TOPICS);
export type PrepTopic = z.infer<typeof PrepTopic>;

export const GuideTip = z.object({ kind: z.enum(["tip", "watch_out"]), text: z.string() });
export type GuideTip = z.infer<typeof GuideTip>;

export const GuidePlaceText = z.object({
  /** The place's usual name in the guide's language. Empty when it has none. */
  name: z.string().default(""),
  about: z.string().default(""),
  /** One or two sentences of history or culture. Empty when there is nothing interesting, and in guides written before Dec 27. */
  story: z.string().default(""),
  tip: GuideTip.nullable().default(null),
  /** The stop's dishes in the guide's language, same order. */
  dishes: z.array(z.string()).default([]),
  /** The steps inside a long visit in the guide's language, same order. */
  inside: z.array(z.object({ name: z.string(), note: z.string() })).default([]),
});
export type GuidePlaceText = z.infer<typeof GuidePlaceText>;

/** What Claude wrote for one trip in one language, as stored. */
export const GuideText = z.object({
  /** Where the travellers come from, as typed. Empty: not given. */
  from: z.string().default(""),
  title: z.string(),
  prep: z.array(z.object({ topic: PrepTopic, text: z.string() })),
  safety: z.string().default(""),
  /** A risk that runs through this trip, such as high altitude. Null for most trips. */
  special: z.object({ title: z.string(), intro: z.string(), points: z.array(z.string()) }).nullable().default(null),
  /** Per day, with the key of the plan day it was written for: a changed day falls back to the plan's own words. */
  days: z.array(z.object({ day: z.number().int(), key: z.string(), theme: z.string(), notes: z.array(z.string()) })),
  /** By provider place id. */
  places: z.record(z.string(), GuidePlaceText),
});
export type GuideText = z.infer<typeof GuideText>;

/** Changes when a day's theme, stops or notes change. */
export function dayKey(day: Pick<Plan["days"][number], "theme" | "stops">, notes: string[]): string {
  const text = [day.theme, ...day.stops.map((s) => s.place.providerPlaceId), ...notes].join("\n");
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h * 33) ^ text.charCodeAt(i)) >>> 0;
  return h.toString(36);
}

export const GUIDE_NOT_SET_UP = "Travel guides are not set up yet: run migration 20261228000000_trip_guides.sql in the Supabase SQL Editor.";
