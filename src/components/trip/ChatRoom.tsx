"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { BarChart3, ExternalLink, MapPinPlus, MoreHorizontal, Plus, SendHorizontal, Trash2, X } from "lucide-react";
import { deleteMessage, loadMessages, markChatRead, sendMessage } from "@/app/chat-actions";
import { requestEdit, toggleKeep } from "@/app/edit-actions";
import { closePoll, castVote, loadPoll } from "@/app/poll-actions";
import { ConfirmSheet } from "@/components/ui/ConfirmSheet";
import { Spinner } from "@/components/ui/Spinner";
import type { Place } from "@/lib/domain/schemas";
import { type ChatMessage, MESSAGE_MAX, PAGE_SIZE, rowToMessage } from "@/lib/groups/chat";
import { isOpen, type Poll, tally } from "@/lib/groups/polls";
import { mentionQuery } from "@/lib/notify/mentions";
import type { Member, Role } from "@/lib/groups/types";
import { openInMapUrl } from "@/lib/maps/open-in-app";
import { browserSupabase } from "@/lib/supabase/browser";
import { PlaceIcon } from "./PlaceIcon";
import { NewPollSheet, PollCard, type PollOutcome } from "./Polls";
import { Avatar } from "./TripGroup";

export type ShareablePlace = { place: Place; label: string };

type Props = {
  tripId: string;
  viewerId: string;
  country: string;
  members: Member[];
  initial: ChatMessage[];
  /** Plan stops and the viewer's saved places, for the share sheet. */
  shareable: ShareablePlace[];
  /** Owner only: the AI edit cost sheet for "Add to plan". */
  editConfirm?: { title: string; detail: string; allowed: boolean };
  /** Places already in the plan (no "Add to plan" on those). */
  inPlan: string[];
  role: Role;
  polls: Poll[];
  /** The plan's stops, for applying "Ask the group" results. */
  stops: { id: string; name: string; day: number }[];
  /** Days in the plan, for moving a stop after a poll. */
  days: number;
};

/** Keeps messages unique by id and in time order; a newer copy (deleted) replaces the old. */
function merge(current: ChatMessage[], incoming: ChatMessage[]) {
  const byId = new Map(current.map((m) => [m.id, m]));
  for (const m of incoming) byId.set(m.id, m);
  return [...byId.values()].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

const time = (iso: string) => new Date(iso).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });

/**
 * The trip's group chat (ADR 0025). New messages arrive over Supabase Realtime
 * (only rows the member may read); in demo mode it polls every few seconds.
 */
export function ChatRoom({ tripId, viewerId, country, members, initial, shareable, editConfirm, inPlan, role, polls: initialPolls, stops, days }: Props) {
  const router = useRouter();
  const [messages, setMessages] = useState(initial);
  const [hasOlder, setHasOlder] = useState(initial.length >= PAGE_SIZE);
  const [text, setText] = useState("");
  const typing = mentionQuery(text);
  const mentionOptions =
    typing === null ? [] : members.filter((m) => m.userId !== viewerId && m.name.toLowerCase().startsWith(typing.toLowerCase()) && m.name.toLowerCase() !== typing.toLowerCase()).slice(0, 6);
  const [error, setError] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);
  const [asking, setAsking] = useState(false);
  const [applying, setApplying] = useState<PollOutcome | null>(null);
  const [toDay, setToDay] = useState<number | null>(null);
  const [polls, setPolls] = useState(() => new Map(initialPolls.map((p) => [p.id, p])));
  const [pollBusy, startPoll] = useTransition();
  // The clock for poll countdowns, ticking every 30 seconds.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);
  const [sending, startSend] = useTransition();
  const [loadingOlder, startOlder] = useTransition();
  const [addPending, startAdd] = useTransition();
  const bottom = useRef<HTMLDivElement>(null);
  const latest = useRef(initial.at(-1)?.createdAt ?? new Date(0).toISOString());
  const names = useMemo(() => new Map(members.map((m) => [m.userId, m])), [members]);
  const planned = useMemo(() => new Set(inPlan), [inPlan]);
  const stopById = useMemo(() => new Map(stops.map((x) => [x.id, x])), [stops]);
  const knownPolls = useRef(new Set(initialPolls.map((p) => p.id)));
  const openPolls = useRef<string[]>([]);

  const refreshPoll = useCallback(
    async (pollId: string) => {
      const r = await loadPoll(tripId, pollId);
      if (r.ok && r.poll) {
        const poll = r.poll;
        knownPolls.current.add(poll.id);
        setPolls((cur) => new Map(cur).set(poll.id, poll));
      }
    },
    [tripId],
  );

  const receive = useCallback(
    (incoming: ChatMessage[]) => {
      if (!incoming.length) return;
      setMessages((cur) => merge(cur, incoming));
      for (const m of incoming) if (m.createdAt > latest.current) latest.current = m.createdAt;
      // Someone joined or left: reload the member list and names.
      if (incoming.some((m) => m.kind === "system")) router.refresh();
      for (const m of incoming) if (m.pollId && !knownPolls.current.has(m.pollId)) void refreshPoll(m.pollId);
      if (document.visibilityState === "visible") void markChatRead(tripId);
    },
    [router, tripId, refreshPoll],
  );

  // New messages, plus fresh counts for open polls: votes don't post messages, so
  // fetching messages alone misses votes cast while the socket was down.
  const catchUp = useCallback(async () => {
    const r = await loadMessages(tripId, { after: latest.current });
    if (r.ok) receive(r.messages);
    for (const id of openPolls.current) void refreshPoll(id);
  }, [tripId, receive, refreshPoll]);

  // Live updates: Realtime when Supabase is on, polling in demo mode.
  // iPhone home-screen apps drop the socket whenever Jom goes to the background
  // and don't always tell the client, so coming back reconnects and catches up,
  // and open polls are also re-read every 20 s as a safety net.
  useEffect(() => {
    void markChatRead(tripId);
    const supabase = browserSupabase();
    const visible = () => document.visibilityState === "visible";
    if (!supabase) {
      const onVisible = () => visible() && void catchUp();
      document.addEventListener("visibilitychange", onVisible);
      const timer = setInterval(() => visible() && void catchUp(), 4000);
      return () => {
        clearInterval(timer);
        document.removeEventListener("visibilitychange", onVisible);
      };
    }
    const subscribe = () =>
      supabase
        .channel(`trip-chat:${tripId}`)
        .on("postgres_changes", { event: "*", schema: "public", table: "trip_messages", filter: `trip_id=eq.${tripId}` }, (payload) => {
          if (payload.new && "id" in payload.new) receive([rowToMessage(payload.new as Parameters<typeof rowToMessage>[0])]);
        })
        // Votes and closing: reload that poll (counts come from every member's row).
        .on("postgres_changes", { event: "*", schema: "public", table: "poll_votes", filter: `trip_id=eq.${tripId}` }, (payload) => {
          const id = (payload.new as { poll_id?: string } | null)?.poll_id;
          if (id) void refreshPoll(id);
        })
        .on("postgres_changes", { event: "UPDATE", schema: "public", table: "polls", filter: `trip_id=eq.${tripId}` }, (payload) => {
          const id = (payload.new as { id?: string } | null)?.id;
          if (id) void refreshPoll(id);
        })
        .subscribe((status) => {
          // Missed anything while connecting or reconnecting? Fetch it.
          if (status === "SUBSCRIBED") void catchUp();
        });
    let channel = subscribe();
    const wake = () => {
      if (!visible()) return;
      if (!supabase.realtime.isConnected() || channel.state !== "joined") {
        void supabase.removeChannel(channel);
        channel = subscribe();
      }
      void catchUp();
    };
    document.addEventListener("visibilitychange", wake);
    window.addEventListener("pageshow", wake);
    window.addEventListener("online", wake);
    window.addEventListener("focus", wake);
    const timer = setInterval(() => {
      if (visible()) for (const id of openPolls.current) void refreshPoll(id);
    }, 20_000);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", wake);
      window.removeEventListener("pageshow", wake);
      window.removeEventListener("online", wake);
      window.removeEventListener("focus", wake);
      void supabase.removeChannel(channel);
    };
  }, [tripId, receive, catchUp, refreshPoll]);

  useEffect(() => {
    openPolls.current = [...polls.values()].filter((p) => isOpen(p, now)).map((p) => p.id);
  }, [polls, now]);

  // Follow the newest message.
  const count = messages.length;
  useEffect(() => {
    bottom.current?.scrollIntoView({ block: "end" });
  }, [count]);

  const send = (input: { kind: "text"; body: string } | { kind: "place"; place: Place; body: string }) =>
    startSend(async () => {
      setError(null);
      const r = await sendMessage(tripId, input);
      if (!r.ok) {
        setError(r.error);
        return;
      }
      if (input.kind === "text") setText("");
      receive([r.message]);
    });

  const submit = () => {
    if (text.trim()) send({ kind: "text", body: text });
  };

  const older = () =>
    startOlder(async () => {
      const r = await loadMessages(tripId, { before: messages[0]?.createdAt });
      if (r.ok) {
        setMessages((cur) => merge(cur, r.messages));
        setHasOlder(r.messages.length >= PAGE_SIZE);
      }
    });

  const remove = (id: string) =>
    startSend(async () => {
      const r = await deleteMessage(tripId, id);
      if (r.ok) setMessages((cur) => cur.map((m) => (m.id === id ? { ...m, body: "", place: null, deletedAt: new Date().toISOString() } : m)));
      else setError(r.error);
    });

  const vote = (pollId: string, optionIds: string[]) =>
    startPoll(async () => {
      setError(null);
      const r = await castVote(tripId, pollId, optionIds);
      if (r.ok && r.poll) {
        const poll = r.poll;
        setPolls((cur) => new Map(cur).set(poll.id, poll));
      } else if (!r.ok) setError(r.error);
    });

  const close = (pollId: string) =>
    startPoll(async () => {
      const r = await closePoll(tripId, pollId);
      if (r.ok && r.poll) {
        const poll = r.poll;
        setPolls((cur) => new Map(cur).set(poll.id, poll));
      } else if (!r.ok) setError(r.error);
    });

  /** The one thing the owner can do with a finished poll, if anything. */
  const outcomeOf = (poll: Poll): PollOutcome | undefined => {
    if (role !== "owner" || isOpen(poll, now)) return undefined;
    const { winners } = tally(poll);
    const win = winners.length === 1 ? poll.options.find((o) => o.id === winners[0]) : undefined;
    if (!win) return undefined;
    const stop = poll.stopId ? stopById.get(poll.stopId) : undefined;
    if (win.place && !planned.has(win.place.providerPlaceId) && editConfirm) return { kind: "add_place", place: win.place, label: `Add ${win.place.name} to the plan` };
    if (!stop || !win.action) return undefined;
    if (win.action === "keep") return { kind: "keep", stopId: stop.id, label: `Pin ${stop.name} (free)` };
    if (!editConfirm) return undefined;
    if (win.action === "move") return { kind: "move", stopId: stop.id, fromDay: stop.day, label: `Move ${stop.name} from Day ${stop.day}` };
    const labels = { remove: `Remove ${stop.name} from Day ${stop.day}`, replace: `Swap ${stop.name} for something else`, more_time: `Give ${stop.name} more time` };
    return { kind: win.action, stopId: stop.id, label: labels[win.action] };
  };

  const apply = (outcome: PollOutcome) => {
    if (outcome.kind !== "keep") {
      setToDay(null);
      setApplying(outcome);
      return;
    }
    startAdd(async () => {
      const r = await toggleKeep(tripId, outcome.stopId, true);
      if (r.error) setError(r.error);
      else router.push(`/trips/${tripId}`);
    });
  };

  const confirmApply = () =>
    startAdd(async () => {
      if (!applying || applying.kind === "keep") return;
      if (applying.kind === "move" && !toDay) return;
      const request =
        applying.kind === "add_place"
          ? { kind: "add_place" as const, place: applying.place }
          : applying.kind === "move"
            ? { kind: "move" as const, stopId: applying.stopId, toDay: toDay! }
            : { kind: applying.kind, stopId: applying.stopId };
      const r = await requestEdit(tripId, request);
      if (r.error) {
        setError(r.error);
        setApplying(null);
        return;
      }
      router.push(`/trips/${tripId}`);
    });

  return (
    <section aria-label="Group chat" className="mt-4 flex flex-col rounded-[18px] bg-card shadow-[0_0_0_1px_var(--color-line)]">
      <div role="log" aria-live="polite" className="flex max-h-[62dvh] min-h-72 flex-col gap-2 overflow-y-auto p-3 md:max-h-[68dvh]">
        {hasOlder && (
          <button type="button" onClick={older} disabled={loadingOlder} className="mx-auto mb-2 inline-flex items-center gap-1.5 rounded-full bg-mist px-3 py-1 text-xs font-bold text-forest ring-1 ring-line">
            {loadingOlder && <Spinner className="size-3" />} Earlier messages
          </button>
        )}
        {messages.length === 0 && (
          <p className="m-auto max-w-xs text-center text-sm text-mute">
            Say hi, or tap + to share a place from the plan or your saves. Everyone in the trip sees it.
          </p>
        )}
        {messages.map((m, i) => {
          const prev = messages[i - 1];
          const newDay = !prev || day(prev.createdAt) !== day(m.createdAt);
          const sameAuthor = prev && !newDay && prev.authorId === m.authorId && prev.kind !== "system";
          return (
            <div key={m.id} className="contents">
              {newDay && <p className="my-1 self-center text-[11px] font-bold text-mute">{day(m.createdAt)}</p>}
              <Message
                message={m}
                mine={m.authorId === viewerId}
                author={m.authorId ? names.get(m.authorId) : undefined}
                showName={!sameAuthor}
                country={country}
                canAdd={Boolean(editConfirm) && m.place !== null && !planned.has(m.place.providerPlaceId)}
                onAdd={() => m.place && setApplying({ kind: "add_place", place: m.place, label: `Add ${m.place.name} to the plan` })}
                onDelete={() => remove(m.id)}
                poll={
                  m.pollId && polls.get(m.pollId) && !m.deletedAt ? (
                    <PollCard
                      poll={polls.get(m.pollId)!}
                      viewerId={viewerId}
                      canClose={role === "owner" || polls.get(m.pollId)!.createdBy === viewerId}
                      outcome={outcomeOf(polls.get(m.pollId)!)}
                      busy={pollBusy || addPending}
                      now={now}
                      onVote={(ids) => vote(m.pollId!, ids)}
                      onClose={() => close(m.pollId!)}
                      onApply={apply}
                    />
                  ) : undefined
                }
              />
            </div>
          );
        })}
        <div ref={bottom} />
      </div>
      {error && (
        <p role="alert" className="px-3 pb-1 text-xs font-semibold text-coral-text">
          {error}
        </p>
      )}
      {mentionOptions.length > 0 && (
        <div role="listbox" aria-label="Mention someone" className="flex gap-2 overflow-x-auto border-t border-line px-2 pt-2">
          {mentionOptions.map((m) => (
            <button
              key={m.userId}
              type="button"
              role="option"
              aria-selected={false}
              onClick={() => setText((t) => `${t.slice(0, t.length - (mentionQuery(t)?.length ?? 0))}${m.name} `)}
              className="h-9 shrink-0 rounded-full bg-lime-soft px-3 text-sm font-bold text-forest"
            >
              @{m.name}
            </button>
          ))}
        </div>
      )}
      <form
        className="flex items-end gap-2 border-t border-line p-2"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <button type="button" onClick={() => setSharing(true)} aria-label="Share a place" className="grid size-11 shrink-0 place-items-center rounded-full bg-mist text-forest ring-1 ring-line">
          <Plus className="size-5" />
        </button>
        <button type="button" onClick={() => setAsking(true)} aria-label="New poll" className="grid size-11 shrink-0 place-items-center rounded-full bg-mist text-forest ring-1 ring-line">
          <BarChart3 className="size-5" />
        </button>
        <label htmlFor="chat-input" className="sr-only">
          Message the group
        </label>
        <textarea
          id="chat-input"
          value={text}
          maxLength={MESSAGE_MAX}
          rows={1}
          placeholder="Message the group…"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              submit();
            }
          }}
          className="max-h-32 min-h-11 flex-1 resize-none rounded-[14px] bg-mist px-3 py-2.5 text-base ring-[1.5px] ring-line focus:outline-none focus:ring-2 focus:ring-forest"
        />
        <button type="submit" disabled={sending || !text.trim()} aria-label="Send" className="grid size-11 shrink-0 place-items-center rounded-full bg-lime text-forest disabled:opacity-50">
          {sending ? <Spinner className="size-4" /> : <SendHorizontal className="size-5" />}
        </button>
      </form>
      {sharing && (
        <ShareSheet
          places={shareable}
          onClose={() => setSharing(false)}
          onPick={(p) => {
            setSharing(false);
            send({ kind: "place", place: p, body: "" });
          }}
        />
      )}
      {asking && <NewPollSheet tripId={tripId} places={shareable} onClose={() => setAsking(false)} onCreated={() => {
        setAsking(false);
        void catchUp();
      }} />}
      {applying && applying.kind !== "keep" && editConfirm && (
        <ConfirmSheet
          title={editConfirm.title}
          detail={editConfirm.detail}
          footnote="You'll see the change on the Plan tab before it's applied."
          allowed={editConfirm.allowed && (applying.kind !== "move" || toDay !== null)}
          pending={addPending}
          onCancel={() => setApplying(null)}
          onConfirm={confirmApply}
        >
          <p className="mt-3 rounded-xl bg-mist p-3 text-sm font-bold">
            {applying.label}
            {applying.kind === "move" && toDay ? ` to Day ${toDay}` : ""}
          </p>
          {applying.kind === "move" && (
            <fieldset className="mt-3">
              <legend className="text-sm font-bold">Which day?</legend>
              <div className="mt-2 flex flex-wrap gap-2">
                {Array.from({ length: days }, (_, i) => i + 1)
                  .filter((d) => d !== applying.fromDay)
                  .map((d) => (
                    <button
                      key={d}
                      type="button"
                      aria-pressed={toDay === d}
                      onClick={() => setToDay(d)}
                      className={`h-10 min-w-16 rounded-[12px] px-3 text-sm font-bold ring-[1.5px] ${toDay === d ? "bg-forest text-lime ring-forest" : "bg-card text-forest ring-line"}`}
                    >
                      Day {d}
                    </button>
                  ))}
              </div>
            </fieldset>
          )}
        </ConfirmSheet>
      )}
    </section>
  );
}

function Message({
  message: m,
  mine,
  author,
  showName,
  country,
  canAdd,
  onAdd,
  onDelete,
  poll,
}: {
  message: ChatMessage;
  mine: boolean;
  author?: Member;
  showName: boolean;
  country: string;
  canAdd: boolean;
  onAdd: () => void;
  onDelete: () => void;
  poll?: React.ReactNode;
}) {
  const [menu, setMenu] = useState(false);
  if (m.kind === "system") {
    return <p className="self-center rounded-full bg-lime-soft px-3 py-1 text-[11px] font-semibold text-lime-text">{m.body}</p>;
  }
  const name = author?.name ?? (m.authorId ? "Former member" : "Jom");
  const body = m.deletedAt ? (
    <p className="rounded-2xl px-3 py-2 text-sm italic text-mute ring-1 ring-line">Message deleted</p>
  ) : m.kind === "poll" ? (
    (poll ?? <p className="rounded-2xl px-3 py-2 text-sm text-mute ring-1 ring-line">Loading poll…</p>)
  ) : m.kind === "place" && m.place ? (
    <PlaceCard place={m.place} country={country} canAdd={canAdd} onAdd={onAdd} />
  ) : (
    <p className={`whitespace-pre-wrap break-words rounded-2xl px-3 py-2 text-sm ${mine ? "rounded-br-md bg-forest text-white" : "rounded-bl-md bg-mist ring-1 ring-line"}`}>{m.body}</p>
  );
  return (
    <div className={`flex max-w-[85%] gap-2 ${mine ? "self-end" : "self-start"}`}>
      {!mine && (showName ? <Avatar member={{ userId: m.authorId ?? "former", name, avatarUrl: author?.avatarUrl }} /> : <span className="w-7 shrink-0" />)}
      <div className={`flex min-w-0 flex-col ${mine ? "items-end" : "items-start"}`}>
        {showName && !mine && <span className="mb-0.5 text-[11px] font-bold text-mute">{name}</span>}
        {body}
        <span className="mt-0.5 flex items-center gap-1.5 text-[10px] text-mute">
          {time(m.createdAt)}
          {mine && !m.deletedAt && (
            <button type="button" onClick={() => setMenu((v) => !v)} aria-label="Message options" aria-expanded={menu} className="grid size-6 place-items-center rounded-full hover:bg-mist">
              <MoreHorizontal className="size-3.5" />
            </button>
          )}
        </span>
        {menu && (
          <button type="button" onClick={onDelete} className="mt-1 inline-flex items-center gap-1 rounded-full bg-coral-soft px-2.5 py-1 text-xs font-bold text-coral-text">
            <Trash2 className="size-3" /> Delete for everyone
          </button>
        )}
      </div>
    </div>
  );
}

function PlaceCard({ place, country, canAdd, onAdd }: { place: Place; country: string; canAdd: boolean; onAdd: () => void }) {
  const open = openInMapUrl(place, country);
  return (
    <span className="flex w-64 max-w-full flex-col gap-2 rounded-2xl bg-card p-2.5 ring-[1.5px] ring-line">
      <span className="flex items-center gap-2.5">
        <PlaceIcon category={place.category} className="size-10" />
        <span className="min-w-0">
          <span className="block truncate text-sm font-extrabold">
            {place.name}
            {place.localName && place.localName !== place.name && <span className="font-medium text-mute"> {place.localName}</span>}
          </span>
          {place.area && <span className="block truncate text-xs text-mute">{place.area}</span>}
        </span>
      </span>
      <span className="flex flex-wrap gap-x-3 gap-y-1 text-xs">
        <a href={open.url} target="_blank" rel="noopener" className="inline-flex items-center gap-1 font-bold text-forest">
          Open in {open.app} <ExternalLink className="size-3" />
        </a>
        {canAdd && (
          <button type="button" onClick={onAdd} className="inline-flex items-center gap-1 font-bold text-lime-text">
            <MapPinPlus className="size-3" /> Add to plan
          </button>
        )}
      </span>
    </span>
  );
}

function ShareSheet({ places, onPick, onClose }: { places: ShareablePlace[]; onPick: (p: Place) => void; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/40 md:items-center" role="dialog" aria-modal="true" aria-labelledby="share-title">
      <div className="max-h-[80dvh] w-full max-w-md overflow-y-auto rounded-t-[28px] bg-card p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] md:rounded-[28px]">
        <div className="flex items-start justify-between">
          <h2 id="share-title" className="text-lg font-extrabold">
            Share a place
          </h2>
          <button type="button" onClick={onClose} aria-label="Close" className="grid size-9 place-items-center rounded-full ring-1 ring-line">
            <X className="size-4" />
          </button>
        </div>
        {places.length === 0 ? (
          <p className="mt-2 text-sm text-mute">No places yet. Once the plan is ready, its stops and your saved places for this city show here.</p>
        ) : (
          <ul className="mt-3 grid gap-2">
            {places.map((p) => (
              <li key={`${p.label}|${p.place.providerPlaceId}`}>
                <button type="button" onClick={() => onPick(p.place)} className="flex w-full items-center gap-3 rounded-2xl p-2 text-left ring-1 ring-line hover:ring-forest">
                  <PlaceIcon category={p.place.category} className="size-10" />
                  <span className="min-w-0">
                    <span className="block truncate font-bold">{p.place.name}</span>
                    <span className="block text-xs text-mute">{p.label}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
