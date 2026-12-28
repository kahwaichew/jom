import { z } from "zod";
import { Budget, CountryCode, Focus, Pace, PlanStop, StaySuggestion, TravelMode, TripLeg } from "@/lib/domain/schemas";

export const TITLE_MAX = 80;
export const INTRO_MAX = 300;
export const COMMENT_MAX = 500;
/** Explore shows this many plans at a time. */
export const PAGE_SIZE = 24;

/**
 * The part of a plan that goes public (ADR 0032): places, order and times.
 * Built only by toPublicPlan, field by field. Anything not named here (dates,
 * bookings, travellers, allergies, notes, chat, bill) can't get in, because
 * Zod drops unknown keys both when publishing and when reading.
 */
export const PublicStop = PlanStop.omit({ kind: true, stayAction: true, origin: true, kept: true }).extend({ kind: z.enum(["visit", "meal"]) });
export type PublicStop = z.infer<typeof PublicStop>;

/** A flight, train or hired car the traveller took. Days count from the trip's first day; an overnight flight can start on day 0. */
export const PublicTransport = z.object({
  mode: z.enum(["train", "flight", "bus", "ferry", "car"]),
  day: z.number().int().min(-30).max(60),
  from: z.string().max(70).optional(),
  to: z.string().max(70).optional(),
  start: z.string().regex(/^\d{2}:\d{2}$/).optional(),
  endDay: z.number().int().min(-30).max(60).optional(),
  end: z.string().regex(/^\d{2}:\d{2}$/).optional(),
});
export type PublicTransport = z.infer<typeof PublicTransport>;

export const PublicPlan = z.object({
  legs: z.array(TripLeg).min(1).max(5),
  country: CountryCode,
  pace: Pace,
  focus: z.array(Focus).min(1).max(4),
  budget: Budget,
  /** 0 = Sunday. Opening hours were checked for these weekdays; the date itself stays private. */
  startWeekday: z.number().int().min(0).max(6),
  days: z
    .array(
      z.object({
        day: z.number().int().min(1),
        theme: z.string().default(""),
        city: z.string().optional(),
        stops: z.array(PublicStop),
        returnMin: z.number().int().nonnegative().optional(),
        returnMode: TravelMode.optional(),
      }),
    )
    .min(1)
    .max(21),
  /** Areas Jom suggested, and (`hotel`) stays the traveller booked, when the owner chose to share them. */
  stays: z.array(StaySuggestion.omit({ booked: true }).extend({ hotel: z.literal(true).optional() })),
  /** Only when the owner chose to share it. */
  transport: z.array(PublicTransport).max(20).optional(),
});
export type PublicPlan = z.infer<typeof PublicPlan>;

/** A card on Explore. */
export type PublicPlanCard = {
  id: string;
  slug: string;
  ownerId: string;
  title: string;
  authorName: string;
  intro: string;
  city: string;
  country: string;
  days: number;
  places: number;
  focus: Focus[];
  likes: number;
  copies: number;
  comments: number;
  views: number;
  featured: boolean;
  hidden: boolean;
  publishedAt: string;
};
export type PublicPlanPage = PublicPlanCard & { plan: PublicPlan };

/** What the owner fills in. */
export const PublishInput = z.object({
  title: z.string().trim().min(1, "Give your plan a title.").max(TITLE_MAX),
  authorName: z.string().trim().min(1, "Choose a name to show.").max(40),
  intro: z.string().trim().max(INTRO_MAX).default(""),
  includeTips: z.boolean().default(true),
  /** Booked stays and transport. Off unless the owner ticks it. */
  includeTravel: z.boolean().default(false),
});
export type PublishInput = z.infer<typeof PublishInput>;

export type PlanComment = { id: string; userId: string; authorName: string; body: string; createdAt: string };

export const ReportReason = z.enum(["private", "spam", "offensive", "unsafe"]);
export type ReportReason = z.infer<typeof ReportReason>;

export const LENGTHS = { short: [1, 3], medium: [4, 7], long: [8, 21] } as const;
export type Length = keyof typeof LENGTHS;
export type ExploreQuery = { q?: string; length?: Length; focus?: Focus; sort: "popular" | "new"; limit: number };

export type AuthorStats = { plans: number; likes: number; copies: number };

export type PublicErrorCode = "plan_not_found" | "too_many_comments" | "own_plan" | "taken_down";
export class PublicPlanError extends Error {
  constructor(readonly code: PublicErrorCode) {
    super(code);
  }
}

export const PUBLIC_NOT_SET_UP = "Public plans are not set up yet: run migration 20261230000000_public_plans.sql in the Supabase SQL Editor.";
