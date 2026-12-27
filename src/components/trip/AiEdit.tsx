"use client";

import { useState, useTransition } from "react";
import { ArrowRightLeft, BarChart3, BedDouble, Clock, MoreHorizontal, Pin, PinOff, RefreshCw, Sparkles, Trash2, Undo2 } from "lucide-react";
import { applyEdit, discardEdit, undoEdit } from "@/app/edit-actions";
import { askGroupAboutStop } from "@/app/poll-actions";
import type { EditRequest, PendingEdit, Plan, PlanStop } from "@/lib/domain/schemas";
import { Spinner } from "@/components/ui/Spinner";
import { AutoRefresh } from "./AutoRefresh";

/** A paid edit waiting for the cost sheet: the request and how to describe it there. */
export type PaidEdit = { request: EditRequest; label: string; confirm?: { title: string; detail: string; allowed: boolean } };

const CHANGE_WORD = { added: "Added", removed: "Removed", moved: "Moved", replaced: "Replaced", retimed: "New times" } as const;

/** What the edit in progress or waiting for review looks like at the top of the plan. */
export function EditBanner({ tripId, edit }: { tripId: string; edit: PendingEdit }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const run = (fn: () => Promise<{ error?: string }>) =>
    start(async () => {
      const r = await fn();
      setError(r.error ?? null);
    });
  const scope = edit.days.length === 1 ? `Day ${edit.days[0]}` : edit.days.length === 2 ? `Days ${edit.days[0]} and ${edit.days[1]}` : "your trip";

  if (edit.status === "running") {
    return (
      <div className="flex items-center gap-3 rounded-2xl bg-forest p-3 text-white" role="status">
        <AutoRefresh everyMs={2500} />
        <Spinner className="size-5 text-lime" />
        <span className="text-sm">
          <b className="block">Jom is editing {scope}…</b>
          <span className="text-white/75">Usually under a minute. You will see the changes before anything is saved.</span>
        </span>
      </div>
    );
  }

  if (edit.status === "failed") {
    return (
      <div className="flex items-start gap-3 rounded-2xl bg-mist p-3 text-sm ring-1 ring-line" role="status">
        <Sparkles className="mt-0.5 size-4 shrink-0 text-lime-text" />
        <p className="flex-1">{edit.error ?? "That edit did not work. Your AI edit was not used."}</p>
        <button type="button" disabled={pending} onClick={() => run(() => discardEdit(tripId, edit.id))} className="font-bold text-forest">
          OK
        </button>
      </div>
    );
  }

  return (
    <section className="rounded-2xl bg-lime-soft p-4 ring-1 ring-[#dcefa8]" aria-label="Edit preview">
      <h3 className="flex items-center gap-2 font-extrabold text-forest">
        <Sparkles className="size-4" /> Preview: Jom&apos;s edit to {scope}
      </h3>
      {edit.summary && <p className="mt-1 text-sm">{edit.summary}</p>}
      {edit.changes.length > 0 && (
        <ul className="mt-2 space-y-1 text-sm">
          {edit.changes.map((c, i) => (
            <li key={i}>
              <b>
                {CHANGE_WORD[c.change]}: {c.name}
              </b>
              {edit.days.length > 1 && <span className="text-mute"> (Day {c.day})</span>}
              <span className="text-mute"> · {c.reason}</span>
            </li>
          ))}
        </ul>
      )}
      {error && <p className="mt-2 text-sm font-semibold text-coral-text">{error}</p>}
      <div className="mt-3 flex gap-2">
        <button
          type="button"
          disabled={pending}
          onClick={() => run(() => discardEdit(tripId, edit.id))}
          className="h-11 flex-1 rounded-[14px] bg-card font-bold text-forest ring-[1.5px] ring-line disabled:opacity-50"
        >
          Discard
        </button>
        <button
          type="button"
          disabled={pending}
          onClick={() => run(() => applyEdit(tripId, edit.id))}
          className="h-11 flex-1 rounded-[14px] bg-forest font-extrabold text-lime disabled:opacity-50"
        >
          {pending ? "Saving…" : "Apply"}
        </button>
      </div>
      <p className="mt-2 text-center text-xs text-mute">Discarding still counts the AI edit. Apply keeps your old plan for Undo.</p>
    </section>
  );
}

/** The free-text box: "make Day 2 chiller", "add a night market". */
export function AskJom({ day, disabled, onAsk }: { day: number; disabled: boolean; onAsk: (edit: PaidEdit) => void }) {
  const [text, setText] = useState("");
  const [wholeTrip, setWholeTrip] = useState(false);
  const ready = text.trim().length >= 3;
  return (
    <form
      className="rounded-2xl bg-card p-3 ring-1 ring-line"
      onSubmit={(e) => {
        e.preventDefault();
        if (!ready || disabled) return;
        const t = text.trim();
        onAsk({ request: { kind: "ask", text: t, day: wholeTrip ? undefined : day }, label: `${wholeTrip ? "Whole trip" : `Day ${day}`}: "${t}"` });
      }}
    >
      <label htmlFor="ask-jom" className="flex items-center gap-2 text-sm font-bold text-lime-text">
        <Sparkles className="size-4" /> Ask Jom to change {wholeTrip ? "the trip" : `Day ${day}`}
      </label>
      <div className="mt-2 flex gap-2">
        <input
          id="ask-jom"
          value={text}
          maxLength={300}
          onChange={(e) => setText(e.target.value)}
          placeholder={wholeTrip ? "Fewer museums, more food" : "Make this day more relaxed"}
          disabled={disabled}
          className="h-11 min-w-0 flex-1 rounded-xl bg-mist px-3 text-sm outline-none ring-1 ring-line focus:ring-2 focus:ring-forest disabled:opacity-60"
        />
        <button type="submit" disabled={!ready || disabled} className="h-11 shrink-0 rounded-xl bg-lime px-4 text-sm font-extrabold text-forest disabled:opacity-50">
          Ask
        </button>
      </div>
      <div className="mt-2 flex items-center justify-between text-xs text-mute">
        <span className="flex gap-1" role="radiogroup" aria-label="What to change">
          {[false, true].map((all) => (
            <button
              key={String(all)}
              type="button"
              role="radio"
              aria-checked={wholeTrip === all}
              onClick={() => setWholeTrip(all)}
              className={`rounded-full px-2.5 py-1 font-bold ${wholeTrip === all ? "bg-forest text-lime" : "ring-1 ring-line"}`}
            >
              {all ? "Whole trip" : "This day"}
            </button>
          ))}
        </span>
        <span>1 AI edit</span>
      </div>
    </form>
  );
}

/** The ⋯ menu on a stop: Keep is free, the rest use 1 AI edit each. */
export function StopMenu({
  stop,
  plan,
  disabled,
  onEdit,
  onKeep,
  tripId,
}: {
  stop: PlanStop;
  plan: Plan;
  disabled: boolean;
  onEdit: (edit: PaidEdit) => void;
  /** Pins or unpins the stop. Free; the plan updates at once. */
  onKeep: (stopId: string, kept: boolean) => void;
  /** Group trips: offer a free poll about this stop. */
  tripId?: string;
}) {
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<"menu" | "replace" | "move">("menu");
  const [hint, setHint] = useState("");
  const name = stop.place.name;
  const close = () => {
    setOpen(false);
    setStep("menu");
    setHint("");
  };
  const paid = (edit: PaidEdit) => {
    close();
    onEdit(edit);
  };
  const item = "flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm font-semibold hover:bg-mist disabled:opacity-50";

  return (
    <div className="relative">
      <button
        type="button"
        aria-label={`Change ${name}`}
        aria-expanded={open}
        disabled={disabled}
        onClick={() => (open ? close() : setOpen(true))}
        className="grid size-8 place-items-center rounded-full text-mute ring-1 ring-line hover:text-ink disabled:opacity-40"
      >
        <MoreHorizontal className="size-4" />
      </button>
      {open && (
        <div className="absolute right-0 top-9 z-30 w-64 rounded-2xl bg-card p-1.5 shadow-lg ring-1 ring-line" role="menu">
          {step === "menu" && (
            <>
              {tripId && <AskGroupItem tripId={tripId} stopId={stop.id} className={item} />}
              <button
                type="button"
                role="menuitem"
                className={item}
                onClick={() => {
                  close();
                  onKeep(stop.id, !stop.kept);
                }}
              >
                {stop.kept ? <PinOff className="size-4" /> : <Pin className="size-4" />}
                {stop.kept ? "Unkeep" : "Keep"} <span className="ml-auto text-xs font-medium text-mute">free</span>
              </button>
              {!stop.kept && (
                <>
                  <button type="button" role="menuitem" className={item} onClick={() => setStep("replace")}>
                    <RefreshCw className="size-4" /> Replace <Cost />
                  </button>
                  <button type="button" role="menuitem" className={item} onClick={() => paid({ request: { kind: "remove", stopId: stop.id }, label: `Remove ${name}` })}>
                    <Trash2 className="size-4" /> Remove <Cost />
                  </button>
                  {plan.days.length > 1 && (
                    <button type="button" role="menuitem" className={item} onClick={() => setStep("move")}>
                      <ArrowRightLeft className="size-4" /> Move to another day <Cost />
                    </button>
                  )}
                </>
              )}
              <button type="button" role="menuitem" className={item} onClick={() => paid({ request: { kind: "more_time", stopId: stop.id }, label: `More time at ${name}` })}>
                <Clock className="size-4" /> More time here <Cost />
              </button>
            </>
          )}
          {step === "replace" && (
            <form
              className="grid gap-2 p-1.5"
              onSubmit={(e) => {
                e.preventDefault();
                const h = hint.trim();
                paid({ request: { kind: "replace", stopId: stop.id, hint: h || undefined }, label: `Replace ${name}${h ? ` with ${h}` : ""}` });
              }}
            >
              <label htmlFor={`hint-${stop.id}`} className="text-xs font-bold text-mute">
                Replace with something like… (optional)
              </label>
              <input
                id={`hint-${stop.id}`}
                value={hint}
                maxLength={200}
                onChange={(e) => setHint(e.target.value)}
                placeholder="a café, somewhere indoors"
                className="h-10 rounded-lg bg-mist px-2.5 text-sm outline-none ring-1 ring-line focus:ring-2 focus:ring-forest"
              />
              <button type="submit" className="h-10 rounded-lg bg-lime text-sm font-extrabold text-forest">
                Replace · 1 AI edit
              </button>
            </form>
          )}
          {step === "move" && (
            <div className="grid gap-1 p-1">
              <p className="px-1.5 py-1 text-xs font-bold text-mute">Move {name} to</p>
              {plan.days
                .filter((d) => d.day !== stop.day)
                .map((d) => (
                  <button
                    key={d.day}
                    type="button"
                    role="menuitem"
                    className={item}
                    onClick={() => paid({ request: { kind: "move", stopId: stop.id, toDay: d.day }, label: `Move ${name} to Day ${d.day}` })}
                  >
                    Day {d.day}
                    <span className="truncate text-xs font-medium text-mute">{d.theme}</span>
                  </button>
                ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function Cost() {
  return <span className="ml-auto text-xs font-medium text-mute">1 AI edit</span>;
}

/** Back to the plan before the last applied edit. Free. */
export function UndoButton({ tripId, disabled }: { tripId: string; disabled: boolean }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <span className="inline-flex items-center gap-2">
      {error && <span className="text-xs font-semibold text-coral-text">{error}</span>}
      <button
        type="button"
        disabled={disabled || pending}
        onClick={() =>
          start(async () => {
            const r = await undoEdit(tripId);
            setError(r.error ?? null);
          })
        }
        className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold text-forest ring-1 ring-line disabled:opacity-50"
      >
        <Undo2 className="size-3.5" /> Undo last edit
      </button>
    </span>
  );
}

/** "Booked your hotel?": the traveller adds a hotel booked after planning. Uses 5 AI edits (Claude re-plans those days). */
export function AddStay({ dates, day, disabled, onAdd }: { dates: string[]; day: number; disabled: boolean; onAdd: (edit: PaidEdit) => void }) {
  const [open, setOpen] = useState(false);
  const last = dates[dates.length - 1];
  const nextDay = (d: string) => {
    const x = new Date(`${d}T00:00:00Z`);
    x.setUTCDate(x.getUTCDate() + 1);
    return x.toISOString().slice(0, 10);
  };
  const [name, setName] = useState("");
  const [checkIn, setCheckIn] = useState(dates[day - 1] ?? dates[0]);
  const [checkOut, setCheckOut] = useState(last > (dates[day - 1] ?? dates[0]) ? last : nextDay(last));
  const ready = name.trim().length >= 2 && checkOut > checkIn;
  if (!open) {
    return (
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen(true)}
        className="flex items-center gap-2 rounded-2xl bg-card p-3 text-left text-sm font-semibold text-forest ring-1 ring-line disabled:opacity-50"
      >
        <BedDouble className="size-4" /> Booked your hotel? Add it to the plan
        <span className="ml-auto text-xs font-medium text-mute">1 or 5 AI edits</span>
      </button>
    );
  }
  const field = "mt-0.5 h-11 w-full min-w-0 rounded-lg bg-mist px-2 text-sm font-semibold outline-none ring-1 ring-line focus:ring-2 focus:ring-forest";
  return (
    <form
      className="grid gap-2 rounded-2xl bg-card p-3 ring-1 ring-line"
      onSubmit={(e) => {
        e.preventDefault();
        if (!ready || disabled) return;
        const n = name.trim();
        onAdd({ request: { kind: "add_stay", stay: { name: n, checkIn, checkOut } }, label: `Add ${n}, ${checkIn} to ${checkOut}` });
        setOpen(false);
      }}
    >
      <p className="flex items-center gap-2 text-sm font-bold text-forest">
        <BedDouble className="size-4" /> Add your hotel
      </p>
      <p className="text-xs text-mute">
        Jom adds check-in and check-out and re-plans those days around your hotel. 1 AI edit if it is within 2 km of the area Jom suggested, 5 if it is
        further away. You see the cost before anything is used.
      </p>
      <label className="block min-w-0">
        <span className="text-xs font-bold text-mute">Hotel name or address</span>
        <input value={name} maxLength={160} onChange={(e) => setName(e.target.value)} placeholder="Hotel Gracery Shinjuku" className={field} />
      </label>
      <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-2">
        <label className="block min-w-0">
          <span className="text-xs font-bold text-mute">Check-in</span>
          <input type="date" value={checkIn} min={dates[0]} max={last} onChange={(e) => setCheckIn(e.target.value)} className={field} />
        </label>
        <label className="block min-w-0">
          <span className="text-xs font-bold text-mute">Check-out</span>
          <input type="date" value={checkOut} min={nextDay(checkIn)} max={nextDay(last)} onChange={(e) => setCheckOut(e.target.value)} className={field} />
        </label>
      </div>
      <div className="flex gap-2">
        <button type="button" onClick={() => setOpen(false)} className="h-11 flex-1 rounded-xl font-bold text-forest ring-1 ring-line">
          Cancel
        </button>
        <button type="submit" disabled={!ready || disabled} className="h-11 flex-1 rounded-xl bg-lime text-sm font-extrabold text-forest disabled:opacity-50">
          {disabled ? "Checking…" : "Check the cost"}
        </button>
      </div>
    </form>
  );
}

/** "Ask the group": a free poll (keep, more time, move, swap or drop this stop), then straight to the chat. */
function AskGroupItem({ tripId, stopId, className }: { tripId: string; stopId: string; className: string }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      <button
        type="button"
        role="menuitem"
        disabled={pending}
        className={className}
        onClick={() =>
          start(async () => {
            const r = await askGroupAboutStop(tripId, stopId);
            if (r && !r.ok) setError(r.error);
          })
        }
      >
        {pending ? <Spinner className="size-4" /> : <BarChart3 className="size-4" />} Ask the group <span className="ml-auto text-xs font-medium text-mute">free</span>
      </button>
      {error && <p role="alert" className="px-2.5 pb-1 text-xs font-semibold text-coral-text">{error}</p>}
    </>
  );
}

/** For members of a group trip (they can't edit the plan): a stop menu with just "Ask the group". */
export function AskGroupMenu({ tripId, stop }: { tripId: string; stop: PlanStop }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative">
      <button
        type="button"
        aria-label={`Ask the group about ${stop.place.name}`}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="grid size-8 place-items-center rounded-full text-mute ring-1 ring-line hover:text-ink"
      >
        <MoreHorizontal className="size-4" />
      </button>
      {open && (
        <div className="absolute right-0 top-9 z-30 w-64 rounded-2xl bg-card p-1.5 shadow-lg ring-1 ring-line" role="menu">
          <AskGroupItem tripId={tripId} stopId={stop.id} className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm font-semibold hover:bg-mist disabled:opacity-50" />
        </div>
      )}
    </div>
  );
}
