/** How long a new or reset invite link works. The database caps it at 30 days. */
export const INVITE_DAYS = 14;
/** People per trip, owner included. Mirrors public.trip_member_cap(), which is what really enforces it. */
export const MAX_MEMBERS = 8;
export const NAME_MAX = 40;

export type Role = "owner" | "member";

export type Member = {
  userId: string;
  name: string;
  role: Role;
  joinedAt: string;
  /** Link to their Google profile picture, for trip mates only. Missing for email sign-ins. */
  avatarUrl?: string | null;
};

export type Invite = { token: string; expiresAt: string };

export type InviteStatus = "ok" | "expired" | "full" | "member";

/** What someone holding a link sees before joining: no emails, no plan. */
export type InvitePreview = {
  tripId: string;
  title: string;
  city: string;
  startDate: string;
  days: number;
  ownerName: string;
  memberNames: string[];
  memberCount: number;
  status: InviteStatus;
};

export type JoinError = "invite_invalid" | "invite_expired" | "trip_full";

export class GroupError extends Error {
  constructor(readonly code: JoinError) {
    super(code);
  }
}

/** Groups arrive with migration 20261222; until it runs, trips behave as before (owner only). */
export const GROUPS_NOT_SET_UP = "Trip groups are not set up yet: run migration 20261222000000_groups.sql in the Supabase SQL Editor.";
