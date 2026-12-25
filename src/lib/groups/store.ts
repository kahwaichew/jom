import type { SupabaseClient } from "@supabase/supabase-js";
import type { Trip } from "@/lib/domain/schemas";
import {
  GROUPS_NOT_SET_UP,
  GroupError,
  MAX_MEMBERS,
  NAME_MAX,
  type Invite,
  type InvitePreview,
  type JoinError,
  type Member,
  type Role,
} from "./types";

/**
 * Trip groups: who is in a trip, its invite link, and display names.
 * Postgres (migration 20261222) is the real gatekeeper; see ADR 0024.
 */
export interface GroupStore {
  /** Everyone in the trip, owner first. Empty when the viewer can't see the trip. */
  members(tripId: string): Promise<Member[]>;
  roleOf(tripId: string, userId: string): Promise<Role | null>;
  /** Trips the user joined as a member (not ones they own). */
  sharedTripIds(userId: string): Promise<string[]>;
  /** The trip's live invite link, if the owner made one. Owner only. */
  invite(tripId: string): Promise<Invite | null>;
  saveInvite(tripId: string, createdBy: string, invite: Invite): Promise<Invite>;
  /** What a link shows before joining, or null for an unknown token. */
  preview(token: string, userId: string): Promise<InvitePreview | null>;
  /** Joins the trip behind a link and returns its id. Throws GroupError. */
  join(token: string, userId: string): Promise<string>;
  /** A member leaving, or the owner removing them. The owner can't be removed. */
  remove(tripId: string, userId: string): Promise<void>;
  displayName(userId: string): Promise<string | null>;
  rename(userId: string, name: string): Promise<void>;
}

export const cleanName = (name: string) => name.replace(/\s+/g, " ").trim().slice(0, NAME_MAX);

const byOwnerThenJoined = (a: Member, b: Member) =>
  a.role === b.role ? a.joinedAt.localeCompare(b.joinedAt) : a.role === "owner" ? -1 : 1;

/** Demo mode (no Supabase): groups kept in memory, owners taken from the trips store. */
export class MemoryGroupStore implements GroupStore {
  private joined: { tripId: string; userId: string; joinedAt: string }[] = [];
  private invites = new Map<string, Invite>();
  private names = new Map<string, string>();

  constructor(
    private readonly trip: (id: string) => Promise<Trip | null>,
    /** Demo stand-in for the database trigger that posts "joined" and "left" lines in the chat. */
    private readonly onMembership: (tripId: string, line: string) => void = () => {},
  ) {}

  private nameOf(userId: string) {
    return this.names.get(userId) ?? "Demo traveller";
  }

  async members(tripId: string) {
    const trip = await this.trip(tripId);
    if (!trip) return [];
    const owner: Member = { userId: trip.ownerId, name: this.nameOf(trip.ownerId), role: "owner", joinedAt: trip.createdAt };
    const rest = this.joined
      .filter((j) => j.tripId === tripId)
      .map((j): Member => ({ userId: j.userId, name: this.nameOf(j.userId), role: "member", joinedAt: j.joinedAt }));
    return [owner, ...rest].sort(byOwnerThenJoined);
  }
  async roleOf(tripId: string, userId: string) {
    return (await this.members(tripId)).find((m) => m.userId === userId)?.role ?? null;
  }
  async sharedTripIds(userId: string) {
    return this.joined.filter((j) => j.userId === userId).map((j) => j.tripId);
  }
  async invite(tripId: string) {
    return this.invites.get(tripId) ?? null;
  }
  async saveInvite(tripId: string, _createdBy: string, invite: Invite) {
    this.invites.set(tripId, invite);
    return invite;
  }
  private tripOfToken(token: string) {
    for (const [tripId, i] of this.invites) if (i.token === token) return { tripId, invite: i };
    return null;
  }
  async preview(token: string, userId: string): Promise<InvitePreview | null> {
    const found = this.tripOfToken(token);
    const trip = found && (await this.trip(found.tripId));
    if (!found || !trip) return null;
    const members = await this.members(trip.id);
    return {
      tripId: trip.id,
      title: trip.plan?.title ?? trip.preferences.city,
      city: trip.preferences.city,
      startDate: trip.preferences.startDate,
      days: trip.preferences.days,
      ownerName: members[0].name,
      memberNames: members.map((m) => m.name),
      memberCount: members.length,
      status: members.some((m) => m.userId === userId)
        ? "member"
        : Date.parse(found.invite.expiresAt) < Date.now()
          ? "expired"
          : members.length >= MAX_MEMBERS
            ? "full"
            : "ok",
    };
  }
  async join(token: string, userId: string) {
    const p = await this.preview(token, userId);
    if (!p) throw new GroupError("invite_invalid");
    if (p.status === "expired") throw new GroupError("invite_expired");
    if (p.status === "full") throw new GroupError("trip_full");
    if (p.status === "ok") {
      this.joined.push({ tripId: p.tripId, userId, joinedAt: new Date().toISOString() });
      this.onMembership(p.tripId, `${this.nameOf(userId)} joined the trip`);
    }
    return p.tripId;
  }
  async remove(tripId: string, userId: string) {
    const before = this.joined.length;
    this.joined = this.joined.filter((j) => !(j.tripId === tripId && j.userId === userId));
    if (this.joined.length < before) this.onMembership(tripId, `${this.nameOf(userId)} is no longer in the trip`);
  }
  async displayName(userId: string) {
    return this.names.get(userId) ?? null;
  }
  async rename(userId: string, name: string) {
    this.names.set(userId, cleanName(name));
  }
  /** Account deletion in demo mode. */
  forgetUser(userId: string) {
    this.joined = this.joined.filter((j) => j.userId !== userId);
    this.names.delete(userId);
  }
}

type DbError = { code?: string; message: string } | null;
/** Table, function or column missing: migration 20261222 has not been run yet. */
const notSetUp = (e: DbError) => Boolean(e && ["42P01", "42883", "PGRST202", "PGRST205"].includes(e.code ?? ""));
const JOIN_ERRORS: JoinError[] = ["invite_invalid", "invite_expired", "trip_full"];

type ProfileRow = { id: string; display_name: string; avatar_url?: string | null };

type PreviewRow = {
  trip_id: string;
  title: string;
  city: string;
  start_date: string;
  days: number;
  owner_name: string | null;
  member_names: string[] | null;
  member_count: number;
  status: InvitePreview["status"];
};

/** Groups in Postgres, always with the request client: row-level security does the checking. */
export class SupabaseGroupStore implements GroupStore {
  constructor(private readonly db: SupabaseClient) {}

  async members(tripId: string) {
    const { data, error } = await this.db
      .from("trip_members")
      .select("user_id, role, joined_at")
      .eq("trip_id", tripId)
      .returns<{ user_id: string; role: Role; joined_at: string }[]>();
    if (notSetUp(error)) return [];
    if (error) throw new Error(`Could not load trip members: ${error.message}`);
    const ids = (data ?? []).map((m) => m.user_id);
    const profiles = new Map<string, ProfileRow>();
    if (ids.length) {
      const read = (columns: string) => this.db.from("profiles").select(columns).in("id", ids).returns<ProfileRow[]>();
      let res = await read("id, display_name, avatar_url");
      // Column missing: migration 20261231 has not been run yet, so everyone keeps their letter.
      if (res.error?.code === "42703") res = await read("id, display_name");
      if (res.error) throw new Error(`Could not load names: ${res.error.message}`);
      for (const p of res.data ?? []) profiles.set(p.id, p);
    }
    return (data ?? [])
      .map((m): Member => {
        const p = profiles.get(m.user_id);
        return { userId: m.user_id, name: p?.display_name ?? "Traveller", role: m.role, joinedAt: m.joined_at, avatarUrl: p?.avatar_url ?? null };
      })
      .sort(byOwnerThenJoined);
  }

  async roleOf(tripId: string, userId: string) {
    const { data, error } = await this.db
      .from("trip_members")
      .select("role")
      .eq("trip_id", tripId)
      .eq("user_id", userId)
      .maybeSingle<{ role: Role }>();
    if (notSetUp(error)) return null;
    if (error) throw new Error(`Could not check trip membership: ${error.message}`);
    return data?.role ?? null;
  }

  async sharedTripIds(userId: string) {
    const { data, error } = await this.db
      .from("trip_members")
      .select("trip_id")
      .eq("user_id", userId)
      .eq("role", "member")
      .returns<{ trip_id: string }[]>();
    if (notSetUp(error)) return [];
    if (error) throw new Error(`Could not list shared trips: ${error.message}`);
    return (data ?? []).map((r) => r.trip_id);
  }

  async invite(tripId: string) {
    const { data, error } = await this.db
      .from("trip_invites")
      .select("token, expires_at")
      .eq("trip_id", tripId)
      .maybeSingle<{ token: string; expires_at: string }>();
    if (notSetUp(error)) return null;
    if (error) throw new Error(`Could not load invite link: ${error.message}`);
    return data ? { token: data.token, expiresAt: data.expires_at } : null;
  }

  async saveInvite(tripId: string, createdBy: string, invite: Invite) {
    const { error } = await this.db.from("trip_invites").upsert(
      { trip_id: tripId, token: invite.token, created_by: createdBy, created_at: new Date().toISOString(), expires_at: invite.expiresAt },
      { onConflict: "trip_id" },
    );
    if (notSetUp(error)) throw new Error(GROUPS_NOT_SET_UP);
    if (error) throw new Error(`Could not save invite link: ${error.message}`);
    return invite;
  }

  async preview(token: string) {
    const { data, error } = await this.db.rpc("invite_preview", { p_token: token });
    if (notSetUp(error)) throw new Error(GROUPS_NOT_SET_UP);
    if (error) throw new Error(`Could not read invite link: ${error.message}`);
    const r = (data as PreviewRow[] | null)?.[0];
    if (!r) return null;
    return {
      tripId: r.trip_id,
      title: r.title,
      city: r.city,
      startDate: r.start_date,
      days: r.days,
      ownerName: r.owner_name ?? "Traveller",
      memberNames: r.member_names ?? [],
      memberCount: r.member_count,
      status: r.status,
    };
  }

  async join(token: string) {
    const { data, error } = await this.db.rpc("join_trip", { p_token: token });
    if (notSetUp(error)) throw new Error(GROUPS_NOT_SET_UP);
    const code = JOIN_ERRORS.find((c) => error?.message === c);
    if (code) throw new GroupError(code);
    if (error || typeof data !== "string") throw new Error(`Could not join trip: ${error?.message ?? "no trip"}`);
    return data;
  }

  async remove(tripId: string, userId: string) {
    const { error } = await this.db.from("trip_members").delete().eq("trip_id", tripId).eq("user_id", userId).eq("role", "member");
    if (error) throw new Error(`Could not remove member: ${error.message}`);
  }

  async displayName(userId: string) {
    const { data, error } = await this.db.from("profiles").select("display_name").eq("id", userId).maybeSingle<{ display_name: string }>();
    if (notSetUp(error)) return null;
    if (error) throw new Error(`Could not load your name: ${error.message}`);
    return data?.display_name ?? null;
  }

  async rename(userId: string, name: string) {
    const { error } = await this.db.from("profiles").update({ display_name: cleanName(name) }).eq("id", userId);
    if (notSetUp(error)) throw new Error(GROUPS_NOT_SET_UP);
    if (error) throw new Error(`Could not save your name: ${error.message}`);
  }
}
