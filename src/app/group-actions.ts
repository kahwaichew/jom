"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { signInUrl } from "@/lib/auth/next-path";
import { cleanName } from "@/lib/groups/store";
import { GroupError, INVITE_DAYS, type Invite, type JoinError } from "@/lib/groups/types";
import { reportError } from "@/lib/observability/report";
import { currentUserId } from "@/lib/session/user";
import { groupStore, requestStores } from "@/lib/store";

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

const failed = (area: string, e: unknown): { ok: false; error: string } => {
  console.error(`[${area}]`, e instanceof Error ? e.message : e);
  reportError(e, { area });
  return { ok: false, error: e instanceof Error && e.message.includes("migration") ? e.message : "Something went wrong. Please try again." };
};

/** The viewer must own the trip. Row-level security checks the same in Postgres. */
async function ownTrip(tripId: string) {
  const userId = await currentUserId();
  if (!userId) redirect(signInUrl(`/trips/${tripId}`));
  const trip = await (await requestStores()).trips.get(tripId);
  return trip && trip.ownerId === userId ? { userId, trip } : null;
}

/** Returns the trip's invite link, making one if there is none (or a fresh one when `reset`). */
export async function getInviteLink(tripId: string, reset = false): Promise<Result<{ invite: Invite }>> {
  const own = await ownTrip(tripId);
  if (!own) return { ok: false, error: "Only the trip's owner can invite people." };
  try {
    const groups = await groupStore();
    const current = reset ? null : await groups.invite(tripId);
    if (current && Date.parse(current.expiresAt) > Date.now()) return { ok: true, invite: current };
    const invite = await groups.saveInvite(tripId, own.userId, {
      // 144 random bits, URL-safe: unguessable, and resetting makes the old link useless.
      token: randomBytes(18).toString("base64url"),
      expiresAt: new Date(Date.now() + INVITE_DAYS * 86_400_000).toISOString(),
    });
    return { ok: true, invite };
  } catch (e) {
    return failed("invite-link", e);
  }
}

export async function removeMember(tripId: string, userId: string): Promise<Result> {
  const own = await ownTrip(tripId);
  if (!own) return { ok: false, error: "Only the trip's owner can remove people." };
  if (userId === own.userId) return { ok: false, error: "You own this trip. Delete it instead." };
  try {
    await (await groupStore()).remove(tripId, userId);
  } catch (e) {
    return failed("remove-member", e);
  }
  revalidatePath(`/trips/${tripId}`);
  return { ok: true };
}

export async function leaveTrip(tripId: string): Promise<Result> {
  const userId = await currentUserId();
  if (!userId) redirect(signInUrl("/trips"));
  try {
    const groups = await groupStore();
    if ((await groups.roleOf(tripId, userId)) !== "member") return { ok: false, error: "Owners can't leave their own trip. Delete it instead." };
    await groups.remove(tripId, userId);
  } catch (e) {
    return failed("leave-trip", e);
  }
  redirect("/trips");
}

const JOIN_MESSAGES: Record<JoinError, string> = {
  invite_invalid: "This invite link doesn't work any more. Ask for a new one.",
  invite_expired: "This invite link has expired. Ask the trip's owner for a new one.",
  trip_full: "This trip is full.",
};

export async function joinTrip(token: string): Promise<Result> {
  const userId = await currentUserId();
  if (!userId) redirect(signInUrl(`/join/${encodeURIComponent(token)}`));
  let tripId: string;
  try {
    tripId = await (await groupStore()).join(token, userId);
  } catch (e) {
    if (e instanceof GroupError) return { ok: false, error: JOIN_MESSAGES[e.code] };
    return failed("join-trip", e);
  }
  redirect(`/trips/${tripId}`);
}

export type NameState = { ok?: boolean; message?: string };

/** The name trip mates see. */
export async function saveDisplayName(_prev: NameState, formData: FormData): Promise<NameState> {
  const userId = await currentUserId();
  if (!userId) return { message: "Please sign in again first." };
  const name = cleanName(String(formData.get("name") ?? ""));
  if (!name) return { message: "Please enter a name." };
  try {
    await (await groupStore()).rename(userId, name);
  } catch (e) {
    const r = failed("rename", e);
    return { message: r.error };
  }
  revalidatePath("/me", "layout");
  return { ok: true, message: "Saved." };
}
