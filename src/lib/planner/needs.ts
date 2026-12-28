import type { Focus, Pace, PlaceCategory, TripPreferences } from "@/lib/domain/schemas";

/** Visit stops per day, before meals. Meals are added by the scheduler. */
const VISITS_PER_DAY: Record<Pace, number> = { relaxed: 2, normal: 3, packed: 5 };
const MEALS_PER_DAY: Record<Pace, ("lunch" | "dinner")[]> = {
  relaxed: ["lunch", "dinner"],
  normal: ["lunch", "dinner"],
  packed: ["lunch", "dinner"],
};
const DAY_START: Record<Pace, string> = { relaxed: "10:00", normal: "09:00", packed: "08:30" };

/** Which place categories each focus pulls in, in order of preference. */
export const FOCUS_CATEGORIES: Record<Focus, PlaceCategory[]> = {
  food: ["cafe"], // food focus mostly upgrades meals; meal spots are picked by the scheduler
  sights: ["sight", "museum"],
  photo: ["viewpoint", "sight"],
  play: ["play"],
  shopping: ["shopping"],
  nature: ["park"],
  night: ["nightlife"],
};

export type TripNeeds = {
  visitsPerDay: number;
  totalVisits: number;
  meals: ("lunch" | "dinner")[];
  dayStart: string;
  /** How many visit slots each category should get across the trip. */
  categoryQuota: Partial<Record<PlaceCategory, number>>;
  slowTravel: boolean;
  avoid: PlaceCategory[];
};

/**
 * Turns preferences into concrete slot counts. Pure code, no LLM:
 * pace sets the number of stops, the focus mix splits them by category,
 * and elders or infants make days lighter and slower.
 */
export function computeNeeds(prefs: TripPreferences): TripNeeds {
  const gentle = prefs.elders > 0 || prefs.infants > 0;
  const visitsPerDay = Math.max(2, VISITS_PER_DAY[prefs.pace] - (gentle && prefs.pace !== "relaxed" ? 1 : 0));
  const totalVisits = visitsPerDay * prefs.days;

  // Spread visit slots over the chosen focuses. Food focus mostly upgrades meals,
  // so it only gets a small share of visit slots (cafes, markets).
  const weights = prefs.focus.map((f) => ({ f, w: f === "food" ? 0.5 : f === "night" ? 0.5 : 1 }));
  const totalW = weights.reduce((s, x) => s + x.w, 0);
  const quota: Partial<Record<PlaceCategory, number>> = {};
  let assigned = 0;
  weights.forEach(({ f, w }, i) => {
    const n = i === weights.length - 1 ? totalVisits - assigned : Math.round((totalVisits * w) / totalW);
    assigned += n;
    const cats = FOCUS_CATEGORIES[f];
    // Split a focus's slots across its categories, favouring the first.
    const first = Math.ceil(n * (cats.length > 1 ? 0.65 : 1));
    quota[cats[0]] = (quota[cats[0]] ?? 0) + first;
    if (cats[1] && n - first > 0) quota[cats[1]] = (quota[cats[1]] ?? 0) + (n - first);
  });

  const avoid: PlaceCategory[] = [];
  if (prefs.infants > 0) avoid.push("nightlife");

  return {
    visitsPerDay,
    totalVisits,
    meals: MEALS_PER_DAY[prefs.pace],
    dayStart: DAY_START[prefs.pace],
    categoryQuota: quota,
    slowTravel: gentle,
    avoid,
  };
}
