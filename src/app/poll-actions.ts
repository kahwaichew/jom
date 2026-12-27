"use server";

import { redirect } from "next/navigation";
import { signInUrl } from "@/lib/auth/next-path";
import { NewPoll, type Poll, POLL_MESSAGES, PollError } from "@/lib/groups/polls";
import { notifyPoll } from "@/lib/notify/group";
import { reportError } from "@/lib/observability/report";
import { currentUserId } from "@/lib/session/user";
import { groupStore, pollStore, requestStores } from "@/lib/store";

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

async function member(tripId: string) {
  const userId = await currentUserId();
  if (!userId) redirect(signInUrl(`/trips/${tripId}/chat`));
  return (await (await groupStore()).roleOf(tripId, userId)) ? userId : null;
}

const NOT_MEMBER = { ok: false, error: POLL_MESSAGES.not_a_member } as const;

function failed(area: string, e: unknown): { ok: false; error: string } {
  if (e instanceof PollError) return { ok: false, error: POLL_MESSAGES[e.code] };
  console.error(`[${area}]`, e instanceof Error ? e.message : e);
  reportError(e, { area });
  return { ok: false, error: e instanceof Error && e.message.includes("migration") ? e.message : "That didn't go through. Please try again." };
}

/** Polls are free: no AI, no cost sheet. Any member can ask. */
export async function createPoll(tripId: string, input: unknown): Promise<Result<{ pollId: string }>> {
  const parsed = NewPoll.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Please check the poll." };
  const userId = await member(tripId);
  if (!userId) return NOT_MEMBER;
  let pollId: string;
  try {
    pollId = await (await pollStore()).create(tripId, parsed.data, userId);
  } catch (e) {
    return failed("poll-create", e);
  }
  await notifyPoll(tripId, userId, parsed.data.question).catch(() => undefined);
  return { ok: true, pollId };
}

/**
 * "Ask the group" from a plan stop: keep it, swap it or drop it, open for a day.
 * The owner applies the result afterwards (an AI edit for swap or drop).
 */
export async function askGroupAboutStop(tripId: string, stopId: string): Promise<Result> {
  const userId = await member(tripId);
  if (!userId) return NOT_MEMBER;
  const trip = await (await requestStores()).trips.get(tripId);
  const day = trip?.plan?.days.find((d) => d.stops.some((s) => s.id === stopId));
  const stop = day?.stops.find((s) => s.id === stopId);
  if (!day || !stop) return { ok: false, error: "That stop isn't in the plan any more." };
  const question = `Keep ${stop.place.name} on Day ${day.day}?`.slice(0, 140);
  try {
    await (await pollStore()).create(
      tripId,
      NewPoll.parse({
        question,
        options: [
          { label: "Keep it as it is", action: "keep" },
          { label: "Give it more time", action: "more_time" },
          { label: "Move it to another day", action: "move" },
          { label: "Swap it for something else", action: "replace" },
          { label: "Drop it", action: "remove" },
        ],
        hours: 24,
        stopId,
      }),
      userId,
    );
  } catch (e) {
    return failed("poll-ask-group", e);
  }
  await notifyPoll(tripId, userId, question).catch(() => undefined);
  redirect(`/trips/${tripId}/chat`);
}

export async function castVote(tripId: string, pollId: string, optionIds: string[]): Promise<Result<{ poll: Poll | null }>> {
  const userId = await member(tripId);
  if (!userId) return NOT_MEMBER;
  try {
    const polls = await pollStore();
    await polls.vote(pollId, optionIds, userId);
    return { ok: true, poll: await polls.get(pollId) };
  } catch (e) {
    return failed("poll-vote", e);
  }
}

export async function closePoll(tripId: string, pollId: string): Promise<Result<{ poll: Poll | null }>> {
  const userId = await member(tripId);
  if (!userId) return NOT_MEMBER;
  try {
    const polls = await pollStore();
    await polls.close(pollId, userId);
    return { ok: true, poll: await polls.get(pollId) };
  } catch (e) {
    return failed("poll-close", e);
  }
}

/** A poll's latest state, for a poll message that arrived live or a vote from someone else. */
export async function loadPoll(tripId: string, pollId: string): Promise<Result<{ poll: Poll | null }>> {
  const userId = await member(tripId);
  if (!userId) return NOT_MEMBER;
  try {
    const poll = await (await pollStore()).get(pollId);
    return { ok: true, poll: poll && poll.tripId === tripId ? poll : null };
  } catch (e) {
    return failed("poll-load", e);
  }
}
