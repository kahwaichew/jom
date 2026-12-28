import type { LatLng, PlanStop, Ticket } from "@/lib/domain/schemas";
import { haversineM } from "@/lib/maps/geo";
import type { MapProvider, RoadTime } from "@/lib/maps/types";
import type { RunStep } from "./agent/run-step";
import { toMin } from "./time";

/**
 * Driving times from the map's own routes. A straight line crosses lakes and
 * mountains: the far shore of Erhai is 9 km from Dali old town, and over an
 * hour by road (Chew's Yunnan plan, Dec 28).
 */

/** Asked before: the road, or null when the map gave none. */
export type Roads = Map<string, RoadTime | null>;
export type Pair = { from: LatLng; to: LatLng };

/** Shorter legs are not worth a map request. */
const MIN_KM = 0.8;
/** Most legs one plan may ask the map about. */
export const MAX_ROADS = 150;

const at = (p: LatLng) => `${p.lat.toFixed(4)},${p.lng.toFixed(4)}`;
export const roadKey = ({ from, to }: Pair) => `${at(from)}>${at(to)}`;

/** Pairs the map has not been asked about yet, each once. */
export function unknownRoads(pairs: Pair[], roads: Roads): Pair[] {
  const fresh = new Map(pairs.filter((p) => !roads.has(roadKey(p)) && haversineM(p.from, p.to) / 1000 >= MIN_KM).map((p) => [roadKey(p), p]));
  return [...fresh.values()].slice(0, Math.max(0, MAX_ROADS - roads.size));
}

/** Asks the map. Never throws: without an answer, plans go on with rough estimates. */
export async function askRoads(pairs: Pair[], provider: MapProvider): Promise<[string, RoadTime | null][]> {
  const times = await provider.driveTimes?.(pairs).catch((e: unknown) => {
    console.error("[road-times] no road times", e instanceof Error ? e.message : e);
    return null;
  });
  return pairs.map((p, i) => [roadKey(p), times?.[i] ?? null]);
}

/** True when a booked train, flight, bus or ferry is taken between two times of a day: that leg is not on the road. */
export function rideBetween(tickets: Ticket[], date: string, from: number, to: number): boolean {
  return tickets.some((t) => {
    const [departDate, departTime] = t.departAt.split("T");
    const [arriveDate, arriveTime] = t.arriveAt?.split("T") ?? [];
    if (departDate !== date && arriveDate !== date) return false;
    const leaves = departDate === date ? toMin(departTime) : 0;
    const lands = arriveDate === date ? toMin(arriveTime) : t.arriveAt ? 24 * 60 : leaves;
    return leaves >= from - 10 && lands <= to + 10;
  });
}

export const TIGHT_DAY = "Some times on this day are tight: check how long it takes to get between stops.";

type Day = { day: number; date: string; stops: PlanStop[]; notes: string[]; returnMin?: number; returnMode?: PlanStop["travelMode"]; returnKm?: number };

/**
 * The saved plan shows real road times: a ridden leg planned shorter than the
 * road takes gets the road's minutes, and the road's length for the other ways
 * to go. The stops and their times stay as Claude planned them.
 */
export async function withRoadTimes<D extends Day>(
  days: D[],
  { hotelOn, tickets, roads = new Map() }: { hotelOn: (night: number) => LatLng | undefined; tickets: Ticket[]; roads?: Roads },
  provider: MapProvider,
  runStep: RunStep,
): Promise<D[]> {
  if (!provider.driveTimes) return days;
  const legsOf = (d: D) => {
    const legs: (Pair & { stop?: number })[] = [];
    let from = hotelOn(d.day - 1);
    let left = 0;
    d.stops.forEach((s, i) => {
      if (from && s.travelMode !== "walk" && !rideBetween(tickets, d.date, left, toMin(s.start))) legs.push({ from, to: s.place.location, stop: i });
      from = s.place.location;
      left = toMin(s.end);
    });
    const home = hotelOn(d.day);
    if (from && home && d.returnMin !== undefined && d.returnMode !== "walk" && d.stops.length > 0) legs.push({ from, to: home });
    return legs;
  };
  const ask = unknownRoads(days.flatMap(legsOf), roads);
  const answers = ask.length ? await runStep("road-times", () => askRoads(ask, provider)) : [];
  const known: Roads = new Map([...roads, ...answers]);

  return days.map((d) => {
    const stops = d.stops.map((s) => ({ ...s }));
    const out: D = { ...d, stops };
    let tight = false;
    for (const leg of legsOf(d)) {
      const road = known.get(roadKey(leg));
      if (!road) continue;
      const real = (planned: number, mode: PlanStop["travelMode"]) => (mode === "transit" ? planned : Math.max(planned, road.minutes));
      if (leg.stop === undefined) {
        out.returnMin = real(d.returnMin!, d.returnMode);
        out.returnKm = road.km;
        continue;
      }
      const s = stops[leg.stop];
      s.travelMin = real(s.travelMin ?? 0, s.travelMode);
      s.roadKm = road.km;
      const before = stops[leg.stop - 1];
      if (before && toMin(before.end) + s.travelMin > toMin(s.start) + 10) tight = true;
    }
    if (tight && !d.notes.includes(TIGHT_DAY)) out.notes = [...d.notes, TIGHT_DAY];
    return out;
  });
}
