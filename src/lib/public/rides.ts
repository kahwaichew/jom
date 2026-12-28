import type { PublicTransport } from "./types";

type RideOnDay = { ride: PublicTransport; /** Where it goes among the day's stops, "HH:MM". */ at: string };

/** The rides to show on a day: where they start, or where an overnight one arrives when it left before Day 1. */
export function ridesOn(transport: PublicTransport[], day: number): RideOnDay[] {
  return transport
    .flatMap((ride) => (ride.day === day ? [{ ride, at: ride.start ?? "00:00" }] : ride.day < 1 && ride.endDay === day ? [{ ride, at: ride.end ?? "00:00" }] : []))
    .sort((a, b) => a.at.localeCompare(b.at));
}

export const rideRoute = ({ from, to }: PublicTransport) => (from && to ? (from === to ? from : `${from} to ${to}`) : to ? `to ${to}` : from ? `from ${from}` : "");

/** "Departs 23:50 the day before · arrives 06:10". Days, never dates. */
export function rideDetail({ mode, day, start, endDay, end }: PublicTransport, shownOn: number): string {
  const on = (d: number) => (d === shownOn ? "" : d === shownOn - 1 ? " the day before" : d === shownOn + 1 ? " the next day" : d >= 1 ? ` on Day ${d}` : " before the trip");
  const words = mode === "car" ? { start: "Picked up", end: "returned" } : { start: "Departs", end: "arrives" };
  const parts = [start || day !== shownOn || mode === "car" ? `${words.start}${start ? ` ${start}` : ""}${on(day)}` : "", endDay !== undefined && (end || endDay !== shownOn) ? `${words.end}${end ? ` ${end}` : ""}${on(endDay)}` : ""];
  const text = parts.filter(Boolean).join(" · ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}
