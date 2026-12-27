import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { Place } from "@/lib/domain/schemas";
import { GROUPS_NOT_SET_UP } from "./types";

/** How long a poll stays open, in hours (the database caps it at 7 days). */
export const POLL_HOURS = [6, 24, 72] as const;
export const POLL_OPTIONS_MAX = 6;

/** What a winning "Ask the group" option does to its stop. "move" leaves the day to the owner when applying. */
export const StopAction = z.enum(["keep", "more_time", "move", "replace", "remove"]);
export type StopAction = z.infer<typeof StopAction>;

export const PollOption = z.object({
  id: z.string(),
  label: z.string(),
  place: Place.nullable(),
  action: StopAction.nullable(),
});
export type PollOption = z.infer<typeof PollOption>;

export type Vote = { userId: string; optionIds: string[] };

export type Poll = {
  id: string;
  tripId: string;
  createdBy: string | null;
  question: string;
  multi: boolean;
  closesAt: string;
  closedAt: string | null;
  /** "Ask the group" polls: the plan stop they are about. */
  stopId: string | null;
  options: PollOption[];
  votes: Vote[];
};

export const NewPoll = z
  .object({
    question: z.string().trim().min(1, "Ask a question first.").max(140),
    options: z
      .array(
        z.object({
          label: z.string().trim().min(1, "Every option needs a name.").max(80),
          place: Place.nullable().default(null),
          action: StopAction.nullable().default(null),
        }),
      )
      .min(2, "Add at least two options.")
      .max(POLL_OPTIONS_MAX),
    multi: z.boolean().default(false),
    hours: z.number().int().min(1).max(168).default(24),
    stopId: z.string().max(80).nullable().default(null),
  })
  .refine((p) => new Set(p.options.map((o) => o.label.toLowerCase())).size === p.options.length, { message: "Two options have the same name.", path: ["options"] });
export type NewPoll = z.input<typeof NewPoll>;

export const isOpen = (p: Pick<Poll, "closedAt" | "closesAt">, now = Date.now()) => !p.closedAt && Date.parse(p.closesAt) > now;

/** Votes per option, and the winning option ids (more than one on a tie; none without votes). */
export function tally(p: Pick<Poll, "options" | "votes">) {
  const counts = new Map(p.options.map((o) => [o.id, 0]));
  for (const v of p.votes) for (const id of v.optionIds) if (counts.has(id)) counts.set(id, (counts.get(id) ?? 0) + 1);
  const top = Math.max(0, ...counts.values());
  const winners = top === 0 ? [] : [...counts].filter(([, n]) => n === top).map(([id]) => id);
  const voters = p.votes.filter((v) => v.optionIds.length > 0).length;
  return { counts, winners, voters };
}

export class PollError extends Error {
  constructor(readonly code: "poll_closed" | "one_choice" | "poll_options" | "poll_not_found" | "not_a_member") {
    super(code);
  }
}

export const POLL_MESSAGES: Record<PollError["code"], string> = {
  poll_closed: "This poll has closed.",
  one_choice: "Pick one option.",
  poll_options: "Polls need 2 to 6 options.",
  poll_not_found: "This poll isn't available.",
  not_a_member: "You're not in this trip any more.",
};

/** Polls in the group chat (migration 20261224, ADR 0026). Writes go through database functions. */
export interface PollStore {
  create(tripId: string, poll: z.output<typeof NewPoll>, userId: string): Promise<string>;
  vote(pollId: string, optionIds: string[], userId: string): Promise<void>;
  close(pollId: string, userId: string): Promise<void>;
  get(pollId: string): Promise<Poll | null>;
  forTrip(tripId: string): Promise<Poll[]>;
}

/** Demo mode: polls in memory. Trip membership and ownership come from the caller's checks. */
export class MemoryPollStore implements PollStore {
  private polls: Poll[] = [];
  constructor(
    private readonly postMessage: (tripId: string, authorId: string, pollId: string) => void,
    private readonly ownerOf: (tripId: string) => Promise<string | null>,
  ) {}

  async create(tripId: string, p: z.output<typeof NewPoll>, userId: string) {
    const id = crypto.randomUUID();
    this.polls.push({
      id,
      tripId,
      createdBy: userId,
      question: p.question,
      multi: p.multi,
      closesAt: new Date(Date.now() + p.hours * 3_600_000).toISOString(),
      closedAt: null,
      stopId: p.stopId,
      options: p.options.map((o) => ({ id: crypto.randomUUID(), label: o.label, place: o.place, action: o.action })),
      votes: [],
    });
    this.postMessage(tripId, userId, id);
    return id;
  }
  async vote(pollId: string, optionIds: string[], userId: string) {
    const p = this.polls.find((x) => x.id === pollId);
    if (!p) throw new PollError("poll_not_found");
    if (!isOpen(p)) throw new PollError("poll_closed");
    const ids = [...new Set(optionIds)];
    if (!p.multi && ids.length > 1) throw new PollError("one_choice");
    if (ids.some((id) => !p.options.some((o) => o.id === id))) throw new PollError("poll_options");
    p.votes = [...p.votes.filter((v) => v.userId !== userId), { userId, optionIds: ids }];
  }
  async close(pollId: string, userId: string) {
    const p = this.polls.find((x) => x.id === pollId);
    if (!p || (p.createdBy !== userId && (await this.ownerOf(p.tripId)) !== userId)) throw new PollError("poll_not_found");
    p.closedAt ??= new Date().toISOString();
  }
  async get(pollId: string) {
    return structuredClone(this.polls.find((x) => x.id === pollId) ?? null);
  }
  async forTrip(tripId: string) {
    return structuredClone(this.polls.filter((p) => p.tripId === tripId));
  }
}

type PollRow = {
  id: string;
  trip_id: string;
  created_by: string | null;
  question: string;
  multi: boolean;
  closes_at: string;
  closed_at: string | null;
  stop_id: string | null;
  poll_options: { id: string; position: number; label: string; place: unknown; action: string | null }[];
  poll_votes: { user_id: string; option_ids: string[] }[];
};
const POLL_COLUMNS = "id, trip_id, created_by, question, multi, closes_at, closed_at, stop_id, poll_options(id, position, label, place, action), poll_votes(user_id, option_ids)";

export function rowToPoll(r: PollRow): Poll {
  return {
    id: r.id,
    tripId: r.trip_id,
    createdBy: r.created_by,
    question: r.question,
    multi: r.multi,
    closesAt: r.closes_at,
    closedAt: r.closed_at,
    stopId: r.stop_id,
    options: [...(r.poll_options ?? [])]
      .sort((a, b) => a.position - b.position)
      .map((o) => {
        const place = o.place ? Place.safeParse(o.place) : null;
        const action = StopAction.safeParse(o.action);
        return { id: o.id, label: o.label, place: place?.success ? place.data : null, action: action.success ? action.data : null };
      }),
    votes: (r.poll_votes ?? []).map((v) => ({ userId: v.user_id, optionIds: v.option_ids ?? [] })),
  };
}

type DbError = { code?: string; message: string } | null;
const notSetUp = (e: DbError) => Boolean(e && ["42P01", "42703", "42883", "PGRST200", "PGRST202", "PGRST205"].includes(e.code ?? ""));
const POLLS_NOT_SET_UP = GROUPS_NOT_SET_UP.replace("20261222000000_groups.sql", "20261224000000_polls.sql");
const CODES = Object.keys(POLL_MESSAGES) as PollError["code"][];

export const POLL_ACTIONS_NOT_SET_UP = "Ask the group needs a database update: run migration 20270101000000_poll_stop_actions.sql in the Supabase SQL Editor.";

function raise(area: string, error: NonNullable<DbError>): never {
  if (notSetUp(error)) throw new Error(POLLS_NOT_SET_UP);
  // 23514: poll_options_action_check from before migration 20270101 (no more_time/move yet).
  if (error.code === "23514" && error.message.includes("action")) throw new Error(POLL_ACTIONS_NOT_SET_UP);
  const code = CODES.find((c) => error.message === c);
  if (code) throw new PollError(code);
  throw new Error(`${area}: ${error.message}`);
}

export class SupabasePollStore implements PollStore {
  constructor(private readonly db: SupabaseClient) {}

  async create(tripId: string, p: z.output<typeof NewPoll>) {
    const { data, error } = await this.db.rpc("create_poll", {
      p_trip: tripId,
      p_question: p.question,
      p_options: p.options,
      p_multi: p.multi,
      p_closes_at: new Date(Date.now() + p.hours * 3_600_000).toISOString(),
      p_stop_id: p.stopId,
    });
    if (error) raise("Could not create the poll", error);
    return data as string;
  }
  async vote(pollId: string, optionIds: string[]) {
    const { error } = await this.db.rpc("cast_vote", { p_poll: pollId, p_option_ids: optionIds });
    if (error) raise("Could not vote", error);
  }
  async close(pollId: string) {
    const { error } = await this.db.rpc("close_poll", { p_poll: pollId });
    if (error) raise("Could not close the poll", error);
  }
  async get(pollId: string) {
    const { data, error } = await this.db.from("polls").select(POLL_COLUMNS).eq("id", pollId).maybeSingle<PollRow>();
    if (notSetUp(error)) return null;
    if (error) throw new Error(`Could not load the poll: ${error.message}`);
    return data ? rowToPoll(data) : null;
  }
  async forTrip(tripId: string) {
    const { data, error } = await this.db.from("polls").select(POLL_COLUMNS).eq("trip_id", tripId).returns<PollRow[]>();
    if (notSetUp(error)) return [];
    if (error) throw new Error(`Could not load polls: ${error.message}`);
    return (data ?? []).map(rowToPoll);
  }
}
