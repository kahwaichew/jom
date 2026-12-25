import { type Trip, tripLegs } from "@/lib/domain/schemas";
import type { PublicPlan } from "@/lib/public/types";
import type { CoverRequest } from "./load";

export const tripCover = (trip: Trip): CoverRequest => ({ id: trip.id, cities: tripLegs(trip.preferences).map((l) => l.city), stops: trip.plan?.days.flatMap((d) => d.stops) ?? [] });

export const publicCover = (id: string, plan: PublicPlan): CoverRequest => ({ id, cities: plan.legs.map((l) => l.city), stops: plan.days.flatMap((d) => d.stops) });
