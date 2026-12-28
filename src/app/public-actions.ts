"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { signInUrl } from "@/lib/auth/next-path";
import { reportError } from "@/lib/observability/report";
import { looksPersonal, planFromPublic, preferencesFromPublic, toPublicPlan } from "@/lib/public/convert";
import { COMMENT_MAX, PublicPlanError, type PublicErrorCode, PublishInput, ReportReason } from "@/lib/public/types";
import { currentUserId } from "@/lib/session/user";
import { groupStore, publicPlanStore, requestStores } from "@/lib/store";

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

const MESSAGES: Record<PublicErrorCode, string> = {
  plan_not_found: "This plan isn't public any more.",
  own_plan: "This is your own plan.",
  too_many_comments: "That's a lot of comments at once. Please wait a while.",
  taken_down: "Jom took this plan down after a report, so it can't be changed. Send feedback on Me if you think that's a mistake.",
};

function failed(area: string, e: unknown): { ok: false; error: string } {
  if (e instanceof PublicPlanError) return { ok: false, error: MESSAGES[e.code] };
  console.error(`[${area}]`, e instanceof Error ? e.message : e);
  reportError(e, { area });
  return { ok: false, error: e instanceof Error && e.message.includes("migration") ? e.message : "Something went wrong. Please try again." };
}

const Slug = z.string().regex(/^[\w-]{8,32}$/);
const Id = z.uuid();

/** Signed-out visitors can read a public plan. Doing anything with it asks them to sign in, then brings them back. */
async function member(slug: string): Promise<string> {
  const userId = await currentUserId();
  if (!userId) redirect(signInUrl(Slug.safeParse(slug).success ? `/p/${slug}` : "/explore"));
  return userId;
}

/** Publishes the owner's trip, or updates its public copy. `confirmed`: publish even if the wording looks personal. */
export async function publishTrip(tripId: string, input: unknown, confirmed = false): Promise<Result<{ slug: string }> | { ok: false; error: string; warn: true }> {
  const userId = await currentUserId();
  if (!userId) redirect(signInUrl(`/trips/${tripId}/share`));
  const parsed = PublishInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  try {
    const trip = await (await requestStores()).trips.get(tripId);
    if (!trip || trip.ownerId !== userId) return { ok: false, error: "Only the trip's owner can share it." };
    if (trip.status !== "ready") return { ok: false, error: "You can share a trip once its plan is ready." };
    const store = await publicPlanStore();
    const current = await store.byTrip(tripId);
    if (current?.hidden) throw new PublicPlanError("taken_down");
    const { title, intro, authorName, includeTips, includeTravel } = parsed.data;
    // If the group can't be read, stop: its names could end up in public.
    const people = (await (await groupStore()).members(tripId)).filter((m) => m.userId !== userId).map((m) => m.name);
    if (!confirmed && looksPersonal(trip, people, `${title} . ${intro}`)) {
      return { ok: false, warn: true, error: "Your title or introduction may mention something personal, such as a booking, a date or a person. Everyone can read it." };
    }
    const plan = toPublicPlan(trip, { includeTips, includeTravel, people });
    if (!plan) return { ok: false, error: "This plan has no places to share yet." };
    const slug = await store.publish({ tripId, ownerId: userId, title, authorName, intro, plan }, randomBytes(9).toString("base64url"));
    revalidatePath(`/trips/${tripId}/share`);
    revalidatePath(`/p/${slug}`);
    return { ok: true, slug };
  } catch (e) {
    return failed("publish-plan", e);
  }
}

export async function takeDownPlan(tripId: string): Promise<Result> {
  const userId = await currentUserId();
  if (!userId) redirect(signInUrl(`/trips/${tripId}/share`));
  try {
    const store = await publicPlanStore();
    if ((await store.byTrip(tripId))?.hidden) throw new PublicPlanError("taken_down");
    await store.takeDown(tripId, userId);
  } catch (e) {
    return failed("take-down-plan", e);
  }
  revalidatePath(`/trips/${tripId}/share`);
  return { ok: true };
}

/** The visible plan behind a link. */
async function visiblePlan(slug: string) {
  const plan = Slug.safeParse(slug).success ? await (await publicPlanStore()).bySlug(slug) : null;
  if (!plan || plan.hidden) throw new PublicPlanError("plan_not_found");
  return plan;
}

export async function likePlan(slug: string, on: boolean): Promise<Result> {
  const userId = await member(slug);
  try {
    const plan = await visiblePlan(slug);
    if (plan.ownerId === userId) throw new PublicPlanError("own_plan");
    await (await publicPlanStore()).setLike(plan.id, userId, on);
    return { ok: true };
  } catch (e) {
    return failed("like-plan", e);
  }
}

const CopyInput = z.object({ startDate: z.iso.date(), adults: z.number().int().min(1).max(20) });

/** Makes the viewer their own private trip from a public plan. Free: no AI runs, so no plan is used up. */
export async function copyPlan(slug: string, input: unknown): Promise<Result> {
  const userId = await member(slug);
  const parsed = CopyInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Please choose a start date and how many of you are going." };
  const tripId = crypto.randomUUID();
  try {
    const source = await visiblePlan(slug);
    const preferences = preferencesFromPublic(source.plan, parsed.data.startDate, parsed.data.adults);
    if (!preferences.success) return { ok: false, error: "This plan can't be copied." };
    await (await requestStores()).trips.create({
      id: tripId,
      ownerId: userId,
      createdAt: new Date().toISOString(),
      status: "ready",
      preferences: preferences.data,
      plan: planFromPublic(source.plan, source.title, parsed.data.startDate),
      error: null,
      usage: null,
      versions: [],
      edit: null,
      progress: null,
    });
    // The trip is saved; a count that fails must not look like a failed copy.
    if (source.ownerId !== userId) await (await publicPlanStore()).recordCopy(source.id, userId).catch((e: unknown) => failed("count-copy", e));
  } catch (e) {
    return failed("copy-plan", e);
  }
  redirect(`/trips/${tripId}`);
}

export async function commentOnPlan(slug: string, text: string): Promise<Result> {
  const userId = await member(slug);
  const body = z.string().trim().min(1).max(COMMENT_MAX).safeParse(text);
  if (!body.success) return { ok: false, error: `Write something first, up to ${COMMENT_MAX} characters.` };
  try {
    const plan = await visiblePlan(slug);
    await (await publicPlanStore()).addComment(plan.id, userId, body.data);
  } catch (e) {
    return failed("comment", e);
  }
  revalidatePath(`/p/${slug}`);
  return { ok: true };
}

export async function deletePlanComment(slug: string, commentId: string): Promise<Result> {
  const userId = await member(slug);
  if (!Id.safeParse(commentId).success) return { ok: false, error: MESSAGES.plan_not_found };
  try {
    await (await publicPlanStore()).deleteComment(commentId, userId);
  } catch (e) {
    return failed("delete-comment", e);
  }
  revalidatePath(`/p/${slug}`);
  return { ok: true };
}

/** Saved for Jom's team to review. Also raised in Sentry, so a report isn't missed. */
export async function reportPlan(slug: string, reason: string, commentId?: string): Promise<Result> {
  const userId = await member(slug);
  const why = ReportReason.safeParse(reason);
  if (!why.success || (commentId !== undefined && !Id.safeParse(commentId).success)) return { ok: false, error: "Please choose a reason." };
  try {
    const plan = await visiblePlan(slug);
    await (await publicPlanStore()).report(plan.id, userId, why.data, commentId);
    reportError(new Error(`Public ${commentId ? "comment" : "plan"} reported: ${why.data}`), { area: "plan-report", ids: { plan: plan.id, comment: commentId } });
    return { ok: true };
  } catch (e) {
    return failed("report-plan", e);
  }
}

/** Once per browser session and plan (the page remembers), never for the owner. Works signed out. */
export async function countPlanView(slug: string): Promise<void> {
  try {
    const plan = await visiblePlan(slug);
    if (plan.ownerId !== (await currentUserId())) await (await publicPlanStore()).countView(slug);
  } catch {
    // A missed view is not worth an error.
  }
}
