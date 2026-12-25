import type { SupabaseClient } from "@supabase/supabase-js";
import type { Focus } from "@/lib/domain/schemas";
import { countPlaces } from "./convert";
import {
  type AuthorStats,
  type ExploreQuery,
  LENGTHS,
  type PlanComment,
  PUBLIC_NOT_SET_UP,
  PublicPlan,
  type PublicPlanCard,
  PublicPlanError,
  type PublicPlanPage,
  type ReportReason,
} from "./types";

export type NewPublicPlan = { tripId: string; ownerId: string; title: string; authorName: string; intro: string; plan: PublicPlan };

/**
 * Public plans with their likes, copies and comments (migration 20261230, ADR 0032).
 * Reads work signed out. Postgres decides who may change what.
 */
export interface PublicPlanStore {
  /** False until the migration has run, so pages can explain instead of failing. */
  ready(): Promise<boolean>;
  explore(query: ExploreQuery): Promise<PublicPlanCard[]>;
  bySlug(slug: string): Promise<PublicPlanPage | null>;
  /** The plans themselves by id, for the covers on Explore. */
  plansOf(ids: string[]): Promise<Map<string, PublicPlan>>;
  /** The public copy of a trip. Owner only. */
  byTrip(tripId: string): Promise<PublicPlanPage | null>;
  /** Publishes a trip, or replaces its public copy and keeps the link, likes and comments. Returns the slug. */
  publish(input: NewPublicPlan, newSlug: string): Promise<string>;
  takeDown(tripId: string, ownerId: string): Promise<void>;
  liked(planIds: string[], userId: string): Promise<Set<string>>;
  setLike(planId: string, userId: string, on: boolean): Promise<void>;
  /** Counts a copy, once per account. */
  recordCopy(planId: string, userId: string): Promise<void>;
  countView(slug: string): Promise<void>;
  /** Newest first. */
  comments(planId: string): Promise<PlanComment[]>;
  addComment(planId: string, userId: string, body: string): Promise<void>;
  /** The comment's author, or the plan's owner. */
  deleteComment(commentId: string, userId: string): Promise<void>;
  report(planId: string, userId: string, reason: ReportReason, commentId?: string): Promise<void>;
  authorStats(ownerId: string): Promise<AuthorStats>;
}

export const COMMENTS_SHOWN = 100;

const searchText = (title: string, plan: PublicPlan) => [title, ...plan.legs.map((l) => l.city)].join(" ").toLowerCase().slice(0, 800);

/** The columns made from a plan, the same for both stores. */
const facts = ({ title, plan }: Pick<NewPublicPlan, "title" | "plan">) => ({
  city: plan.legs[0].city,
  country: plan.country,
  days: plan.days.length,
  places: countPlaces(plan),
  focus: plan.focus,
  search: searchText(title, plan),
});

type MemoryRow = PublicPlanPage & { tripId: string; search: string };

/** Demo mode (no Supabase). */
export class MemoryPublicPlanStore implements PublicPlanStore {
  private rows: MemoryRow[] = [];
  private likes: { planId: string; userId: string }[] = [];
  private copies: { planId: string; userId: string }[] = [];
  private notes: (PlanComment & { planId: string })[] = [];

  constructor(
    private readonly tripExists: (tripId: string) => Promise<boolean>,
    private readonly nameOf: (userId: string) => Promise<string>,
  ) {}

  /** Stand-in for "on delete cascade": a deleted trip takes its public copy with it. */
  private async live() {
    const keep = await Promise.all(this.rows.map((r) => this.tripExists(r.tripId)));
    this.rows = this.rows.filter((_, i) => keep[i]);
    return this.rows;
  }
  private page(r: MemoryRow): PublicPlanPage {
    const count = (list: { planId: string }[]) => list.filter((x) => x.planId === r.id).length;
    const { tripId: _trip, search: _search, ...page } = r;
    return structuredClone({ ...page, likes: count(this.likes), copies: count(this.copies), comments: count(this.notes) });
  }
  async ready() {
    return true;
  }
  async explore({ q, length, focus, sort, limit }: ExploreQuery) {
    const [min, max] = length ? LENGTHS[length] : [1, 99];
    return (await this.live())
      .filter((r) => !r.hidden && r.days >= min && r.days <= max && (!focus || r.focus.includes(focus)) && (!q || r.search.includes(q.toLowerCase())))
      .map((r) => this.page(r))
      .sort((a, b) => (sort === "popular" ? Number(b.featured) - Number(a.featured) || b.likes - a.likes : 0) || b.publishedAt.localeCompare(a.publishedAt))
      .slice(0, limit);
  }
  async plansOf(ids: string[]) {
    return new Map((await this.live()).filter((r) => !r.hidden && ids.includes(r.id)).map((r) => [r.id, structuredClone(r.plan)]));
  }
  async bySlug(slug: string) {
    const r = (await this.live()).find((x) => x.slug === slug);
    return r ? this.page(r) : null;
  }
  async byTrip(tripId: string) {
    const r = (await this.live()).find((x) => x.tripId === tripId);
    return r ? this.page(r) : null;
  }
  async publish(input: NewPublicPlan, newSlug: string) {
    const { tripId, ownerId, title, authorName, intro, plan } = input;
    const old = (await this.live()).find((r) => r.tripId === tripId);
    const content = structuredClone({ title, authorName, intro, plan, ...facts(input) });
    if (old) {
      Object.assign(old, content);
      return old.slug;
    }
    this.rows.push({
      ...content,
      id: crypto.randomUUID(),
      slug: newSlug,
      tripId,
      ownerId,
      likes: 0,
      copies: 0,
      comments: 0,
      views: 0,
      featured: false,
      hidden: false,
      publishedAt: new Date().toISOString(),
    });
    return newSlug;
  }
  async takeDown(tripId: string, ownerId: string) {
    this.drop((r) => r.tripId === tripId && r.ownerId === ownerId);
  }
  private drop(which: (r: MemoryRow) => boolean) {
    const gone = new Set(this.rows.filter(which).map((r) => r.id));
    const rest = <T extends { planId: string }>(list: T[]) => list.filter((x) => !gone.has(x.planId));
    this.rows = this.rows.filter((r) => !gone.has(r.id));
    this.likes = rest(this.likes);
    this.copies = rest(this.copies);
    this.notes = rest(this.notes);
  }
  async liked(planIds: string[], userId: string) {
    return new Set(this.likes.filter((l) => l.userId === userId && planIds.includes(l.planId)).map((l) => l.planId));
  }
  private someoneElses(planId: string, userId: string) {
    const r = this.rows.find((x) => x.id === planId && !x.hidden);
    if (!r) throw new PublicPlanError("plan_not_found");
    if (r.ownerId === userId) throw new PublicPlanError("own_plan");
  }
  async setLike(planId: string, userId: string, on: boolean) {
    if (on) this.someoneElses(planId, userId);
    this.likes = this.likes.filter((l) => !(l.planId === planId && l.userId === userId));
    if (on) this.likes.push({ planId, userId });
  }
  async recordCopy(planId: string, userId: string) {
    this.someoneElses(planId, userId);
    if (!this.copies.some((c) => c.planId === planId && c.userId === userId)) this.copies.push({ planId, userId });
  }
  async countView(slug: string) {
    const r = this.rows.find((x) => x.slug === slug);
    if (r) r.views += 1;
  }
  async comments(planId: string) {
    return this.notes
      .filter((n) => n.planId === planId)
      .map(({ planId: _plan, ...n }) => n)
      .reverse()
      .slice(0, COMMENTS_SHOWN);
  }
  async addComment(planId: string, userId: string, body: string) {
    if (!this.rows.some((r) => r.id === planId && !r.hidden)) throw new PublicPlanError("plan_not_found");
    this.notes.push({ id: crypto.randomUUID(), planId, userId, authorName: await this.nameOf(userId), body, createdAt: new Date().toISOString() });
  }
  async deleteComment(commentId: string, userId: string) {
    this.notes = this.notes.filter((n) => !(n.id === commentId && (n.userId === userId || this.rows.some((r) => r.id === n.planId && r.ownerId === userId))));
  }
  async report() {}
  async authorStats(ownerId: string) {
    const own = (await this.live()).filter((r) => r.ownerId === ownerId && !r.hidden).map((r) => this.page(r));
    return { plans: own.length, likes: own.reduce((n, r) => n + r.likes, 0), copies: own.reduce((n, r) => n + r.copies, 0) };
  }
  /** Account deletion in demo mode. */
  forgetUser(userId: string) {
    this.drop((r) => r.ownerId === userId);
    this.likes = this.likes.filter((l) => l.userId !== userId);
    this.copies = this.copies.filter((c) => c.userId !== userId);
    this.notes = this.notes.filter((n) => n.userId !== userId);
  }
}

type DbError = { code?: string; message: string } | null;
/** Table or function missing: migration 20261230 has not been run yet. */
const notSetUp = (e: DbError) => ["42P01", "42883", "PGRST202", "PGRST205"].includes(e?.code ?? "");
const FORBIDDEN = "42501";
const DUPLICATE = "23505";

function check(error: DbError, doing: string) {
  if (!error) return;
  if (notSetUp(error)) throw new Error(PUBLIC_NOT_SET_UP);
  if (error.message === "plan_not_found" || error.message === "too_many_comments") throw new PublicPlanError(error.message);
  // The rules refuse likes, copies and reports on plans that are gone, hidden or your own.
  if (error.code === FORBIDDEN) throw new PublicPlanError("plan_not_found");
  throw new Error(`Could not ${doing}: ${error.message}`);
}

/** No trip_id here: signed-out visitors have no permission to read it. */
const CARD = "id, slug, owner_id, title, author_name, intro, city, country, days, places, focus, likes, copies, comments, views, featured, hidden, published_at";
type CardRow = {
  id: string;
  slug: string;
  owner_id: string;
  title: string;
  author_name: string;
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
  published_at: string;
};
const toCard = ({ owner_id, author_name, published_at, ...r }: CardRow): PublicPlanCard => ({ ...r, ownerId: owner_id, authorName: author_name, publishedAt: published_at });

export class SupabasePublicPlanStore implements PublicPlanStore {
  constructor(
    private readonly db: SupabaseClient,
    /** Secret-key client, only for counting views. */
    private readonly system?: SupabaseClient,
  ) {}

  async ready() {
    const { error } = await this.db.from("public_plans").select("id").limit(1);
    return !notSetUp(error);
  }

  async explore({ q, length, focus, sort, limit }: ExploreQuery) {
    let query = this.db.from("public_plans").select(CARD).eq("hidden", false);
    if (q) query = query.ilike("search", `%${q.replace(/[\\%_]/g, "\\$&")}%`);
    if (length) query = query.gte("days", LENGTHS[length][0]).lte("days", LENGTHS[length][1]);
    if (focus) query = query.contains("focus", [focus]);
    if (sort === "popular") query = query.order("featured", { ascending: false }).order("likes", { ascending: false });
    const { data, error } = await query.order("published_at", { ascending: false }).limit(limit).returns<CardRow[]>();
    if (notSetUp(error)) return [];
    check(error, "load public plans");
    return (data ?? []).map(toCard);
  }

  async plansOf(ids: string[]) {
    const out = new Map<string, PublicPlan>();
    if (!ids.length) return out;
    const { data, error } = await this.db.from("public_plans").select("id, plan").in("id", ids).eq("hidden", false).returns<{ id: string; plan: unknown }[]>();
    check(error, "load plan covers");
    for (const r of data ?? []) {
      const plan = PublicPlan.safeParse(r.plan);
      if (plan.success) out.set(r.id, plan.data);
    }
    return out;
  }

  private async one(column: "slug" | "trip_id", value: string) {
    const { data, error } = await this.db.from("public_plans").select(`${CARD}, plan`).eq(column, value).maybeSingle<CardRow & { plan: unknown }>();
    if (notSetUp(error)) return null;
    check(error, "load this public plan");
    if (!data) return null;
    const { plan, ...card } = data;
    // Written through the database's own rules, so checked again before showing.
    const parsed = PublicPlan.safeParse(plan);
    return parsed.success ? { ...toCard(card), plan: parsed.data } : null;
  }
  bySlug(slug: string) {
    return this.one("slug", slug);
  }
  byTrip(tripId: string) {
    return this.one("trip_id", tripId);
  }

  async publish(input: NewPublicPlan, newSlug: string) {
    const content = { title: input.title, author_name: input.authorName, intro: input.intro, plan: input.plan, ...facts(input) };
    const { data, error } = await this.db
      .from("public_plans")
      .update({ ...content, updated_at: new Date().toISOString() })
      .eq("trip_id", input.tripId)
      .eq("owner_id", input.ownerId)
      .select("slug")
      .maybeSingle<{ slug: string }>();
    check(error, "update the public plan");
    if (data) return data.slug;
    const { error: failed } = await this.db.from("public_plans").insert({ ...content, slug: newSlug, trip_id: input.tripId, owner_id: input.ownerId });
    check(failed, "publish the plan");
    return newSlug;
  }

  async takeDown(tripId: string, ownerId: string) {
    const { error } = await this.db.from("public_plans").delete().eq("trip_id", tripId).eq("owner_id", ownerId);
    check(error, "take down the plan");
  }

  async liked(planIds: string[], userId: string) {
    if (!planIds.length) return new Set<string>();
    const { data, error } = await this.db.from("plan_likes").select("plan_id").eq("user_id", userId).in("plan_id", planIds).returns<{ plan_id: string }[]>();
    check(error, "load your likes");
    return new Set((data ?? []).map((r) => r.plan_id));
  }

  async setLike(planId: string, userId: string, on: boolean) {
    const { error } = on
      ? await this.db.from("plan_likes").insert({ plan_id: planId, user_id: userId })
      : await this.db.from("plan_likes").delete().eq("plan_id", planId).eq("user_id", userId);
    if (error?.code === DUPLICATE) return; // Already liked, for example from a second tap.
    check(error, "save your like");
  }

  async recordCopy(planId: string, userId: string) {
    const { error } = await this.db.from("plan_copies").insert({ plan_id: planId, user_id: userId });
    if (error?.code === DUPLICATE) return;
    check(error, "count the copy");
  }

  async countView(slug: string) {
    if (!this.system) return;
    const { error } = await this.system.rpc("count_plan_view", { p_slug: slug });
    check(error, "count the view");
  }

  async comments(planId: string) {
    const { data, error } = await this.db
      .from("plan_comments")
      .select("id, user_id, author_name, body, created_at")
      .eq("plan_id", planId)
      .order("created_at", { ascending: false })
      .limit(COMMENTS_SHOWN)
      .returns<{ id: string; user_id: string; author_name: string; body: string; created_at: string }[]>();
    check(error, "load comments");
    return (data ?? []).map((c): PlanComment => ({ id: c.id, userId: c.user_id, authorName: c.author_name, body: c.body, createdAt: c.created_at }));
  }

  async addComment(planId: string, _userId: string, body: string) {
    const { error } = await this.db.rpc("add_plan_comment", { p_plan: planId, p_body: body });
    check(error, "post your comment");
  }

  async deleteComment(commentId: string) {
    const { error } = await this.db.from("plan_comments").delete().eq("id", commentId);
    check(error, "delete the comment");
  }

  async report(planId: string, userId: string, reason: ReportReason, commentId?: string) {
    const { error } = await this.db.from("plan_reports").insert({ plan_id: planId, comment_id: commentId ?? null, user_id: userId, reason });
    check(error, "send your report");
  }

  async authorStats(ownerId: string) {
    const { data, error } = await this.db.rpc("plan_author_stats", { p_owner: ownerId });
    if (notSetUp(error)) return { plans: 0, likes: 0, copies: 0 };
    check(error, "load the author's badges");
    return (data as AuthorStats[] | null)?.[0] ?? { plans: 0, likes: 0, copies: 0 };
  }
}
