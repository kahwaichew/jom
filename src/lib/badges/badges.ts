import type { Trip } from "@/lib/domain/schemas";
import { tripLegs } from "@/lib/domain/schemas";
import { addDays } from "@/lib/planner/time";
import type { AuthorStats } from "@/lib/public/types";

/**
 * Passport stamps and badges, worked out from finished trips and public plans
 * each time Me opens. Nothing is stored, so a deleted trip takes its share
 * with it. Travel badges say what was planned: Jom doesn't track anyone.
 */
export type BadgeId =
  | "pavement-pounder"
  | "shutterbug"
  | "dumpling-hunter"
  | "metro-master"
  | "culture-vulture"
  | "border-hopper"
  | "trailblazer"
  | "crowd-pleaser"
  | "trip-starter";

export type Badge = { id: BadgeId; name: string; how: string; have: number; goal: number; earned: boolean };
export type Stamp = { country: string; cities: string[] };

const WALK_KM_PER_MIN = 4.5 / 60;

/** Trips whose last day has passed. */
export const finishedTrips = (trips: Trip[], today: string) =>
  trips.filter((t) => t.status === "ready" && t.plan && addDays(t.preferences.startDate, t.preferences.days - 1) < today);

export function stamps(finished: Trip[]): Stamp[] {
  const byCountry = new Map<string, Set<string>>();
  for (const t of finished) {
    for (const l of tripLegs(t.preferences)) {
      const cities = byCountry.get(l.country) ?? new Set();
      byCountry.set(l.country, cities.add(l.city));
    }
  }
  return [...byCountry].map(([country, cities]) => ({ country, cities: [...cities] }));
}

const badge = (id: BadgeId, name: string, how: string, have: number, goal: number): Badge => ({ id, name, how, have: Math.min(have, goal), goal, earned: have >= goal });

export function travelBadges(finished: Trip[]): Badge[] {
  const stops = finished.flatMap((t) => t.plan!.days.flatMap((d) => d.stops));
  const count = (which: (s: (typeof stops)[number]) => boolean) => stops.filter(which).length;
  const walked = stops.filter((s) => s.travelMode === "walk").reduce((km, s) => km + (s.travelMin ?? 0) * WALK_KM_PER_MIN, 0);
  return [
    badge("pavement-pounder", "Pavement Pounder", "Walk 20 km between stops", Math.floor(walked), 20),
    badge("shutterbug", "Shutterbug", "Visit 15 sights and viewpoints", count((s) => s.kind === "visit" && ["sight", "viewpoint"].includes(s.place.category)), 15),
    badge("dumpling-hunter", "Dumpling Hunter", "Stop for food 12 times", count((s) => s.kind === "meal" || (s.kind === "visit" && ["food", "cafe"].includes(s.place.category))), 12),
    badge("metro-master", "Metro Master", "Take 15 metro or bus rides", count((s) => s.travelMode === "transit"), 15),
    badge("culture-vulture", "Culture Vulture", "Visit 5 museums", count((s) => s.kind === "visit" && s.place.category === "museum"), 5),
    badge("border-hopper", "Border Hopper", "Travel in 3 countries", stamps(finished).length, 3),
  ];
}

/** Earned with public plans. Based on likes and copies, one per account, never on views, which anyone could run up. */
export function creatorBadges(s: AuthorStats): Badge[] {
  return [
    badge("trailblazer", "Trailblazer", "Share a plan publicly", s.plans, 1),
    badge("crowd-pleaser", "Crowd Pleaser", "Get 25 likes on your plans", s.likes, 25),
    badge("trip-starter", "Trip Starter", "10 people use your plans", s.copies, 10),
  ];
}
