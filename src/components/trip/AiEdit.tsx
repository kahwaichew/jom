"use client";

import { useState, useTransition } from "react";
import { ArrowRightLeft, Clock, MoreHorizontal, Pin, PinOff, RefreshCw, Sparkles, Trash2, Undo2 } from "lucide-react";
import { applyEdit, discardEdit, toggleKeep, undoEdit } from "@/app/edit-actions";
import type { EditRequest, PendingEdit, Plan, PlanStop } from "@/lib/domain/schemas";
import { Spinner } from "@/components/ui/Spinner";
import { AutoRefresh } from "./AutoRefresh";

/** A paid edit waiting for the cost sheet: the request and how to describe it there. */
export type PaidEdit = { request: EditRequest; label: string };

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
  tripId,
  stop,
  plan,
  disabled,
  onEdit,
}: {
  tripId: string;
  stop: PlanStop;
  plan: Plan;
  disabled: boolean;
  onEdit: (edit: PaidEdit) => void;
}) {
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<"menu" | "replace" | "move">("menu");
  const [hint, setHint] = useState("");
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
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
              <button
                type="button"
                role="menuitem"
                className={item}
                disabled={pending}
                onClick={() =>
                  start(async () => {
                    const r = await toggleKeep(tripId, stop.id);
                    setError(r.error ?? null);
                    if (!r.error) close();
                  })
                }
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
              {error && <p className="px-2.5 py-1 text-xs font-semibold text-coral-text">{error}</p>}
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
