"use client";

import { useState, useTransition } from "react";
import { Check, Copy, LogOut, Share2, UserPlus, Users, X } from "lucide-react";
import { getInviteLink, leaveTrip, removeMember } from "@/app/group-actions";
import { PictureOrLetter } from "@/components/ui/PictureOrLetter";
import { Spinner } from "@/components/ui/Spinner";
import { MAX_MEMBERS, type Invite, type Member, type Role } from "@/lib/groups/types";

const COLORS = ["bg-coral", "bg-day-2", "bg-day-3", "bg-day-4", "bg-day-5", "bg-day-6", "bg-forest", "bg-day-7"];
const colorOf = (id: string) => COLORS[[...id].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % COLORS.length];

type Face = Pick<Member, "userId" | "name" | "avatarUrl">;

/** Pass avatarUrl only where everyone looking is in the trip; public pages keep the letter (ADR 0034). */
export function Avatar({ member, size = "sm" }: { member: Face; size?: "sm" | "md" }) {
  return (
    <span
      aria-hidden="true"
      className={`relative grid shrink-0 place-items-center rounded-full font-extrabold text-white ring-2 ring-card ${colorOf(member.userId)} ${size === "sm" ? "size-7 text-xs" : "size-9 text-sm"}`}
    >
      <PictureOrLetter name={member.name} url={member.avatarUrl} />
    </span>
  );
}

export function AvatarStack({ members, max = 4 }: { members: Face[]; max?: number }) {
  return (
    <span className="flex -space-x-2">
      {members.slice(0, max).map((m) => (
        <Avatar key={m.userId} member={m} />
      ))}
      {members.length > max && (
        <span className="grid size-7 place-items-center rounded-full bg-mist text-[11px] font-bold text-forest ring-2 ring-card">+{members.length - max}</span>
      )}
    </span>
  );
}

const expiry = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short" });

/**
 * Faces in the trip header and the group sheet: the owner shares one invite
 * link and removes people; members see who's going and can leave. ADR 0024.
 */
export function TripGroup({
  tripId,
  role,
  viewerId,
  members,
  invite = null,
}: {
  tripId: string;
  role: Role;
  viewerId: string;
  members: Member[];
  /** The owner's current link, if any (shown again when the sheet reopens). */
  invite?: Invite | null;
}) {
  const [open, setOpen] = useState(false);
  const owner = members.find((m) => m.role === "owner");
  const others = members.filter((m) => m.userId !== viewerId);
  return (
    <>
      <div className="flex max-w-full flex-wrap items-center justify-center gap-2 md:shrink-0 md:flex-nowrap">
        {members.length > 1 && <AvatarStack members={members} />}
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="inline-flex h-9 items-center gap-1.5 rounded-full bg-lime px-3 text-sm font-bold text-forest"
        >
          {role === "owner" ? <UserPlus className="size-4" /> : <Users className="size-4" />}
          {role === "owner" ? (members.length > 1 ? "Group" : "Invite friends") : `${members.length} going`}
        </button>
        {role === "member" && owner && <span className="text-xs text-mute md:order-first md:max-w-32 md:text-right lg:max-w-48">Only {owner.name} can change this plan.</span>}
      </div>
      {open && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/40 md:items-center" role="dialog" aria-modal="true" aria-labelledby="group-title">
          <div className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-t-[28px] bg-card p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] md:rounded-[28px]">
            <div className="flex items-start justify-between">
              <h2 id="group-title" className="text-lg font-extrabold">
                Trip group
              </h2>
              <button type="button" onClick={() => setOpen(false)} aria-label="Close" className="grid size-9 place-items-center rounded-full ring-1 ring-line">
                <X className="size-4" />
              </button>
            </div>
            {role === "owner" ? (
              <InviteLink tripId={tripId} full={members.length >= MAX_MEMBERS} initial={invite} />
            ) : (
              <p className="mt-1 text-sm text-mute">You can see the plan and map. Only {owner?.name ?? "the owner"} can change the plan.</p>
            )}
            <ul className="mt-4 divide-y divide-line">
              {members.map((m) => (
                <MemberRow key={m.userId} tripId={tripId} member={m} isMe={m.userId === viewerId} canRemove={role === "owner" && m.role === "member"} />
              ))}
            </ul>
            {role === "owner" && others.length === 0 && <p className="mt-2 text-xs text-mute">Nobody else yet. Share the link to bring friends in.</p>}
            {role === "member" && <LeaveTrip tripId={tripId} />}
          </div>
        </div>
      )}
    </>
  );
}

function InviteLink({ tripId, full, initial }: { tripId: string; full: boolean; initial: Invite | null }) {
  // An expired link is treated as none: Get invite link makes a fresh one.
  const [invite, setInvite] = useState<Invite | null>(() => (initial && Date.parse(initial.expiresAt) > Date.now() ? initial : null));
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [pending, start] = useTransition();
  const url = invite ? `${window.location.origin}/join/${invite.token}` : "";
  const load = (reset: boolean) =>
    start(async () => {
      setError(null);
      setCopied(false);
      const r = await getInviteLink(tripId, reset);
      if (r.ok) setInvite(r.invite);
      else setError(r.error);
    });
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      setError("Couldn't copy. Press and hold the link to copy it.");
    }
  };
  const share = async () => {
    try {
      await navigator.share({ title: "Join my trip on Jom", url });
    } catch {
      // Cancelled, or sharing isn't available: the Copy button still works.
    }
  };

  if (!invite) {
    return (
      <div className="mt-2">
        <p className="text-sm text-mute">Friends who open the link sign in, see the plan and map, and join the group chat when it arrives.</p>
        <button
          type="button"
          disabled={pending || full}
          onClick={() => load(false)}
          className="mt-3 inline-flex h-12 w-full items-center justify-center gap-2 rounded-[14px] bg-lime font-extrabold text-forest disabled:opacity-50"
        >
          {pending ? <Spinner className="size-4" /> : <UserPlus className="size-5" />} {full ? `Trip is full (${MAX_MEMBERS} people)` : "Get invite link"}
        </button>
        {error && <p role="alert" className="mt-2 text-xs font-semibold text-coral-text">{error}</p>}
      </div>
    );
  }
  return (
    <div className="mt-3">
      <div className="flex items-center gap-2 rounded-[14px] bg-mist p-1 pl-3 ring-[1.5px] ring-forest">
        <input readOnly value={url} aria-label="Invite link" onFocus={(e) => e.currentTarget.select()} className="min-w-0 flex-1 bg-transparent text-sm outline-none" />
        <button type="button" onClick={copy} className="inline-flex h-10 items-center gap-1 rounded-[10px] px-3 text-sm font-bold text-lime-text">
          {copied ? <Check className="size-4" /> : <Copy className="size-4" />} {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <div className="mt-2 flex gap-2">
        {typeof navigator !== "undefined" && "share" in navigator && (
          <button type="button" onClick={share} className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-[14px] bg-lime font-extrabold text-forest">
            <Share2 className="size-4" /> Share link
          </button>
        )}
        <button
          type="button"
          disabled={pending}
          onClick={() => load(true)}
          className="inline-flex h-11 flex-1 items-center justify-center gap-1.5 rounded-[14px] text-sm font-bold text-forest ring-[1.5px] ring-line"
        >
          {pending && <Spinner className="size-4" />} New link
        </button>
      </div>
      <p className="mt-2 text-center text-xs text-mute">
        Works until {expiry(invite.expiresAt)} · up to {MAX_MEMBERS} people. A new link stops the old one working.
      </p>
      {full && <p className="mt-1 text-center text-xs font-semibold text-coral-text">The trip is full: remove someone to make room.</p>}
      {error && <p role="alert" className="mt-2 text-xs font-semibold text-coral-text">{error}</p>}
    </div>
  );
}

function MemberRow({ tripId, member, isMe, canRemove }: { tripId: string; member: Member; isMe: boolean; canRemove: boolean }) {
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <li className="py-2.5">
      <div className="flex items-center gap-3">
        <Avatar member={member} size="md" />
        <div className="min-w-0 flex-1">
          <p className="truncate font-bold">
            {member.name}
            {isMe && <span className="font-medium text-mute"> (you)</span>}
          </p>
          {member.role === "owner" && <p className="text-xs text-mute">Owner · changes the plan</p>}
        </div>
        {canRemove && !asking && (
          <button type="button" onClick={() => setAsking(true)} className="rounded-full bg-coral-soft px-2.5 py-1 text-xs font-bold text-coral-text">
            Remove
          </button>
        )}
      </div>
      {asking && (
        <div role="alertdialog" aria-label={`Remove ${member.name}?`} className="mt-2 flex items-center gap-2 rounded-xl bg-coral-soft p-2 text-coral-text">
          <p className="flex-1 text-xs font-semibold">Remove {member.name} from this trip?</p>
          <button type="button" disabled={pending} onClick={() => setAsking(false)} className="h-8 rounded-lg bg-card px-2.5 text-xs font-bold text-forest ring-1 ring-line">
            Keep
          </button>
          <button
            type="button"
            disabled={pending}
            onClick={() =>
              start(async () => {
                const r = await removeMember(tripId, member.userId);
                if (!r.ok) setError(r.error);
              })
            }
            className="inline-flex h-8 items-center gap-1 rounded-lg bg-coral-text px-2.5 text-xs font-bold text-white"
          >
            {pending && <Spinner className="size-3" />} Remove
          </button>
        </div>
      )}
      {error && <p role="alert" className="mt-1 text-xs font-semibold text-coral-text">{error}</p>}
    </li>
  );
}

export function LeaveTrip({ tripId, compact = false }: { tripId: string; compact?: boolean }) {
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  if (!asking) {
    return (
      <button
        type="button"
        role={compact ? "menuitem" : undefined}
        onClick={() => setAsking(true)}
        className={
          compact
            ? "flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-sm font-bold text-coral-text hover:bg-coral-soft"
            : "mt-4 inline-flex items-center gap-1.5 text-sm font-bold text-coral-text"
        }
      >
        <LogOut className="size-4" /> Leave trip
      </button>
    );
  }
  return (
    <div role="alertdialog" aria-label="Leave this trip?" className={`${compact ? "p-2" : "mt-4 rounded-xl bg-coral-soft p-3"} text-coral-text`}>
      <p className="font-extrabold">Leave this trip?</p>
      <p className="mt-1 text-xs">It disappears from your trips. You can come back with an invite link.</p>
      <div className="mt-3 flex gap-2">
        <button type="button" disabled={pending} onClick={() => setAsking(false)} className="h-9 flex-1 rounded-[10px] bg-card text-sm font-bold text-forest ring-1 ring-line">
          Stay
        </button>
        <button
          type="button"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const r = await leaveTrip(tripId);
              if (r && !r.ok) setError(r.error);
            })
          }
          className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-[10px] bg-coral-text text-sm font-bold text-white"
        >
          {pending && <Spinner className="size-4" />} Leave
        </button>
      </div>
      {error && <p role="alert" className="mt-2 text-xs font-semibold">{error}</p>}
    </div>
  );
}
