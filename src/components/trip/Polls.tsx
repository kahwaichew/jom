"use client";

import { useState, useTransition } from "react";
import { BarChart3, Check, MapPin, Plus, X } from "lucide-react";
import { createPoll } from "@/app/poll-actions";
import { Spinner } from "@/components/ui/Spinner";
import type { Place } from "@/lib/domain/schemas";
import { isOpen, type Poll, type PollOption, POLL_HOURS, POLL_OPTIONS_MAX, tally } from "@/lib/groups/polls";
import type { ShareablePlace } from "./ChatRoom";
import { PlaceIcon } from "./PlaceIcon";

/** What the owner can do with a finished poll. Computed by the chat from the plan. */
export type PollOutcome =
  | { kind: "add_place"; place: Place; label: string }
  | { kind: "replace" | "remove" | "more_time"; stopId: string; label: string }
  /** The owner picks the day when applying; `fromDay` is where the stop is now. */
  | { kind: "move"; stopId: string; fromDay: number; label: string }
  | { kind: "keep"; stopId: string; label: string };

const left = (iso: string, now: number) => {
  const h = (Date.parse(iso) - now) / 3_600_000;
  if (h < 1) return `${Math.max(1, Math.round(h * 60))}m left`;
  if (h < 48) return `${Math.round(h)}h left`;
  return `${Math.round(h / 24)} days left`;
};

/**
 * A poll in the chat: tap to vote (or change your vote), live bars, close early
 * (asker or owner). When it's done, the owner gets one button that applies the result.
 */
export function PollCard({
  poll,
  viewerId,
  canClose,
  outcome,
  busy,
  now,
  onVote,
  onClose,
  onApply,
}: {
  poll: Poll;
  viewerId: string;
  canClose: boolean;
  outcome?: PollOutcome;
  busy: boolean;
  now: number;
  onVote: (optionIds: string[]) => void;
  onClose: () => void;
  onApply: (outcome: PollOutcome) => void;
}) {
  const open = isOpen(poll, now);
  const { counts, winners, voters } = tally(poll);
  const mine = new Set(poll.votes.find((v) => v.userId === viewerId)?.optionIds ?? []);
  const top = Math.max(1, ...counts.values());
  const toggle = (o: PollOption) => {
    if (!open || busy) return;
    if (poll.multi) onVote(mine.has(o.id) ? [...mine].filter((id) => id !== o.id) : [...mine, o.id]);
    else onVote(mine.has(o.id) ? [] : [o.id]);
  };
  return (
    <div className={`w-72 max-w-full rounded-2xl bg-card p-3 ${open ? "ring-2 ring-forest" : "ring-[1.5px] ring-line"}`}>
      <div className="flex items-start justify-between gap-2">
        <p className="flex items-start gap-1.5 text-sm font-extrabold">
          <BarChart3 className="mt-0.5 size-4 shrink-0" /> {poll.question}
        </p>
        <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold ${open ? "bg-coral-soft text-coral-text" : "bg-lime-soft text-lime-text"}`}>
          {open ? left(poll.closesAt, now) : "Closed"}
        </span>
      </div>
      <ul className="mt-2 grid gap-1.5">
        {poll.options.map((o) => {
          const n = counts.get(o.id) ?? 0;
          const won = !open && winners.includes(o.id);
          return (
            <li key={o.id}>
              <button
                type="button"
                disabled={!open || busy}
                aria-pressed={mine.has(o.id)}
                onClick={() => toggle(o)}
                className={`w-full rounded-xl p-2 text-left ring-[1.5px] ${mine.has(o.id) ? "ring-forest" : "ring-line"} ${open ? "hover:ring-forest" : ""}`}
              >
                <span className="flex items-center justify-between gap-2 text-xs font-bold">
                  <span className="flex min-w-0 items-center gap-1.5">
                    {mine.has(o.id) && <Check className="size-3.5 shrink-0 text-lime-text" />}
                    {o.place && <MapPin className="size-3.5 shrink-0 text-mute" />}
                    <span className="truncate">{o.label}</span>
                  </span>
                  <span>{n}</span>
                </span>
                <span className="mt-1 block h-2 overflow-hidden rounded-full bg-mist">
                  <span className={`block h-full rounded-full ${(open ? mine.has(o.id) : won) ? "bg-forest" : "bg-line"}`} style={{ width: `${(n / top) * 100}%` }} />
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <p className="mt-2 text-[11px] text-mute">
        {voters} {voters === 1 ? "vote" : "votes"}
        {open ? ` · ${poll.multi ? "pick any" : "pick one"}, tap again to change` : winners.length > 1 ? " · it's a tie: decide in the chat" : ""}
      </p>
      {open && canClose && (
        <button type="button" disabled={busy} onClick={onClose} className="mt-2 text-xs font-bold text-forest underline-offset-2 hover:underline">
          Close poll now
        </button>
      )}
      {!open && outcome && (
        <button
          type="button"
          disabled={busy}
          onClick={() => onApply(outcome)}
          className="mt-2 inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-[12px] bg-forest text-sm font-extrabold text-lime disabled:opacity-50"
        >
          {outcome.label}
        </button>
      )}
    </div>
  );
}

type Draft = { key: number; label: string; place: Place | null };

/** New poll: a question, 2 to 6 options (typed, or places from the plan or saves), and how long. */
export function NewPollSheet({ tripId, places, onClose, onCreated }: { tripId: string; places: ShareablePlace[]; onClose: () => void; onCreated: () => void }) {
  const [question, setQuestion] = useState("");
  const [options, setOptions] = useState<Draft[]>([
    { key: 1, label: "", place: null },
    { key: 2, label: "", place: null },
  ]);
  const [hours, setHours] = useState<number>(24);
  const [multi, setMulti] = useState(false);
  const [picking, setPicking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const nextKey = () => Math.max(0, ...options.map((o) => o.key)) + 1;
  const filled = options.filter((o) => o.label.trim());

  const addPlace = (p: Place) => {
    setPicking(false);
    setOptions((cur) => {
      const blank = cur.findIndex((o) => !o.label.trim());
      const next = { key: nextKey(), label: p.name, place: p };
      if (blank >= 0) return cur.map((o, i) => (i === blank ? { ...next, key: o.key } : o));
      return cur.length < POLL_OPTIONS_MAX ? [...cur, next] : cur;
    });
  };

  const submit = () =>
    start(async () => {
      setError(null);
      const r = await createPoll(tripId, { question, options: filled.map((o) => ({ label: o.label, place: o.place })), hours, multi });
      if (r.ok) onCreated();
      else setError(r.error);
    });

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/40 md:items-center" role="dialog" aria-modal="true" aria-labelledby="poll-title">
      <div className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-t-[28px] bg-card p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] md:rounded-[28px]">
        <div className="flex items-start justify-between">
          <h2 id="poll-title" className="text-lg font-extrabold">
            New poll
          </h2>
          <button type="button" onClick={onClose} aria-label="Close" className="grid size-9 place-items-center rounded-full ring-1 ring-line">
            <X className="size-4" />
          </button>
        </div>
        {picking ? (
          <div className="mt-3">
            <button type="button" onClick={() => setPicking(false)} className="text-sm font-bold text-lime-text">
              ← Back to the poll
            </button>
            <ul className="mt-2 grid gap-2">
              {places.map((p) => (
                <li key={`${p.label}|${p.place.providerPlaceId}`}>
                  <button type="button" onClick={() => addPlace(p.place)} className="flex w-full items-center gap-3 rounded-2xl p-2 text-left ring-1 ring-line hover:ring-forest">
                    <PlaceIcon category={p.place.category} className="size-9" />
                    <span className="min-w-0">
                      <span className="block truncate font-bold">{p.place.name}</span>
                      <span className="block text-xs text-mute">{p.label}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <>
            <label htmlFor="poll-question" className="mt-3 block text-xs font-bold text-mute">
              Question
            </label>
            <input
              id="poll-question"
              value={question}
              maxLength={140}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Dinner on Day 2?"
              className="mt-1 h-11 w-full rounded-[12px] bg-mist px-3 text-base ring-[1.5px] ring-line focus:outline-none focus:ring-2 focus:ring-forest"
            />
            <p className="mt-3 text-xs font-bold text-mute">Options</p>
            <ul className="mt-1 grid gap-2">
              {options.map((o, i) => (
                <li key={o.key} className="flex items-center gap-2">
                  {o.place ? <MapPin className="size-4 shrink-0 text-lime-text" /> : <span className="w-4 shrink-0 text-center text-xs font-bold text-mute">{i + 1}</span>}
                  <input
                    value={o.label}
                    maxLength={80}
                    aria-label={`Option ${i + 1}`}
                    onChange={(e) => setOptions((cur) => cur.map((x) => (x.key === o.key ? { ...x, label: e.target.value, place: e.target.value === x.place?.name ? x.place : null } : x)))}
                    placeholder={i === 0 ? "Ichiran" : "Sushi Dai"}
                    className="h-11 min-w-0 flex-1 rounded-[12px] bg-mist px-3 text-base ring-[1.5px] ring-line focus:outline-none focus:ring-2 focus:ring-forest"
                  />
                  {options.length > 2 && (
                    <button type="button" aria-label={`Remove option ${i + 1}`} onClick={() => setOptions((cur) => cur.filter((x) => x.key !== o.key))} className="grid size-9 shrink-0 place-items-center rounded-full ring-1 ring-line">
                      <X className="size-4" />
                    </button>
                  )}
                </li>
              ))}
            </ul>
            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
              {options.length < POLL_OPTIONS_MAX && (
                <button type="button" onClick={() => setOptions((cur) => [...cur, { key: nextKey(), label: "", place: null }])} className="inline-flex items-center gap-1 text-sm font-bold text-lime-text">
                  <Plus className="size-4" /> Add option
                </button>
              )}
              {places.length > 0 && options.length <= POLL_OPTIONS_MAX && (
                <button type="button" onClick={() => setPicking(true)} className="inline-flex items-center gap-1 text-sm font-bold text-lime-text">
                  <MapPin className="size-4" /> Add a place
                </button>
              )}
            </div>
            <p className="mt-4 text-xs font-bold text-mute">Open for</p>
            <div className="mt-1 flex gap-2">
              {POLL_HOURS.map((h) => (
                <button
                  key={h}
                  type="button"
                  aria-pressed={hours === h}
                  onClick={() => setHours(h)}
                  className={`h-9 rounded-full px-3.5 text-sm font-bold ${hours === h ? "bg-forest text-lime" : "bg-card ring-1 ring-line"}`}
                >
                  {h < 48 ? `${h} h` : `${h / 24} days`}
                </button>
              ))}
            </div>
            <label className="mt-4 flex items-center justify-between gap-3 text-sm font-semibold">
              Let people pick more than one
              <input type="checkbox" checked={multi} onChange={(e) => setMulti(e.target.checked)} className="size-5 accent-forest" />
            </label>
            {error && (
              <p role="alert" className="mt-3 text-xs font-semibold text-coral-text">
                {error}
              </p>
            )}
            <button
              type="button"
              disabled={pending || !question.trim() || filled.length < 2}
              onClick={submit}
              className="mt-4 inline-flex h-12 w-full items-center justify-center gap-2 rounded-[14px] bg-forest font-extrabold text-lime disabled:opacity-50"
            >
              {pending && <Spinner className="size-4" />} Post poll
            </button>
            <p className="mt-2 text-center text-xs text-mute">Polls are free. Nothing in the plan changes until the owner applies a result.</p>
          </>
        )}
      </div>
    </div>
  );
}
