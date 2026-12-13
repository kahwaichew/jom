import { z } from "zod";
import { Place } from "@/lib/domain/schemas";

/** How much of a day a spot takes: a quick stop, half a day, or the whole day (Ba Na Hills, a theme park). */
export const SpotLength = z.enum(["short", "half_day", "full_day"]);
export type SpotLength = z.infer<typeof SpotLength>;
/** When a spot is best: sunset viewpoints late, temples early, night markets after dinner. */
export const BestTime = z.enum(["any", "morning", "afternoon", "sunset", "evening", "night"]);
export type BestTime = z.infer<typeof BestTime>;

/**
 * One candidate in a city's spot pool: a famous sight or a popular day trip.
 * Every spot is a real place found on the map provider. The AI may suggest
 * names, but nothing enters the pool unless the map finds it (ADR 0011).
 */
export const Spot = z.object({
  kind: z.enum(["spot", "day_trip"]),
  place: Place,
  /** One short line on why travellers go, for the spot list. */
  why: z.string().default(""),
  /** Who put it forward: the AI, a map search, or Jom's hand-picked list. */
  source: z.enum(["ai", "search", "curated"]),
  /** Opening hours as the map gives them, for example "Monday: 9:00 AM – 5:00 PM". */
  hours: z.array(z.string()).optional(),
  /** Travel knowledge from the AI (ADR 0013). Missing on pools built before it, and on search results. */
  visitMin: z.number().int().positive().optional(),
  length: SpotLength.optional(),
  bestTime: BestTime.optional(),
  /** Names of other pool spots that travellers usually combine with this one on the same day. */
  pairsWith: z.array(z.string()).optional(),
});
export type Spot = z.infer<typeof Spot>;

export const CityPhoto = z.object({
  uri: z.string().url(),
  /** Google requires the photographer's name next to the photo. */
  author: z.string().optional(),
  authorUri: z.string().optional(),
  fetchedAt: z.string(),
});
export type CityPhoto = z.infer<typeof CityPhoto>;

export const PoolStatus = z.enum(["building", "ready", "failed"]);
export type PoolStatus = z.infer<typeof PoolStatus>;

/** Everything Jom keeps per city: the spot pool and a cover photo. Shared by all users. */
export type CityPool = {
  cityKey: string;
  city: string;
  country: string;
  status: PoolStatus;
  spots: Spot[];
  photo: CityPhoto | null;
  updatedAt: string;
};

/** "Kuala Lumpur" + "my" -> "MY:kuala lumpur". One pool per city, whoever asks. */
export function cityKey(city: string, country: string): string {
  return `${country.trim().toUpperCase()}:${city.trim().toLowerCase().replace(/\s+/g, " ")}`;
}

/** Google's terms allow keeping place details for up to 30 days. */
export const POOL_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
/** A build that has not finished after this long is treated as dead and may restart. */
export const BUILD_TIMEOUT_MS = 10 * 60 * 1000;

/** A pool built while the AI was unavailable is rebuilt once it is back, after this long. */
export const NO_AI_MAX_AGE_MS = 60 * 60 * 1000;

export function needsBuild(pool: CityPool | null, now = Date.now(), { aiAvailable = false } = {}): boolean {
  if (!pool) return true;
  const age = now - Date.parse(pool.updatedAt);
  if (pool.status === "building") return age > BUILD_TIMEOUT_MS;
  if (pool.status === "failed") return age > BUILD_TIMEOUT_MS;
  if (aiAvailable && !pool.spots.some((s) => s.source === "ai")) return age > NO_AI_MAX_AGE_MS;
  // Built before the AI added visit lengths and best times: rebuild now, the planner relies on them.
  if (aiAvailable && !pool.spots.some((s) => s.visitMin !== undefined)) return true;
  return age > POOL_MAX_AGE_MS;
}
