"use client";

import { Trash2, X } from "lucide-react";
import type { TripDay } from "@/lib/domain/schemas";
import type { Destination } from "@/lib/maps/destinations";
import type { DayDraft } from "@/lib/trips/outline";
import { DestinationSearch } from "./DestinationSearch";
import { ChipsInput, Segmented } from "./fields";

export const KIND_OPTIONS: { value: TripDay["kind"]; label: string }[] = [
  { value: "explore", label: "Explore" },
  { value: "day_trip", label: "Day trip" },
  { value: "travel", label: "Travel" },
  { value: "auto", label: "Jom decides" },
];

const AROUND_OPTIONS: { value: TripDay["getAround"]; label: string }[] = [
  { value: "any", label: "Any" },
  { value: "car", label: "Car" },
  { value: "transit", label: "Transit" },
  { value: "walk", label: "Walk" },
  { value: "taxi", label: "Taxi" },
];

const KIND_HINT: Record<TripDay["kind"], string> = {
  explore: "Spend the day in and around where you sleep.",
  day_trip: "Go out for the day and come back to where you sleep.",
  travel: "Move to a new place. Add cities you pass through on the way.",
  auto: "Jom plans this day for you.",
};

export const regionName = (code: string) => {
  try {
    return new Intl.DisplayNames(["en"], { type: "region" }).of(code) ?? code;
  } catch {
    return code;
  }
};

export const asDestination = (s: TripDay["sleepIn"]): Destination | null => (s ? { city: s.city, country: s.country, label: `${s.city}, ${regionName(s.country)}` } : null);

/** The sheet for one day of the outline: what kind of day, where you sleep, where you go, how you get around. */
export function DayEditor({
  day,
  number,
  dateLabel,
  canRemove,
  onChange,
  onRemove,
  onClose,
}: {
  day: DayDraft;
  number: number;
  dateLabel: string;
  canRemove: boolean;
  onChange: (patch: Partial<DayDraft>) => void;
  onRemove: () => void;
  onClose: () => void;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/40 md:items-center" role="dialog" aria-modal="true" aria-labelledby="day-editor-title" onClick={onClose}>
      <div
        className="max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-[28px] bg-card p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] md:rounded-[28px]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <h2 id="day-editor-title" className="text-lg font-extrabold">
            Day {number} · {dateLabel}
          </h2>
          <button type="button" onClick={onClose} aria-label="Close" className="grid size-9 shrink-0 place-items-center rounded-full ring-1 ring-line">
            <X className="size-4" />
          </button>
        </div>

        <div className="mt-4 grid gap-4">
          <div>
            <span className="text-sm font-bold">This day is</span>
            <Segmented label="This day is" small options={KIND_OPTIONS} value={day.kind} onChange={(kind) => onChange({ kind })} />
            <p className="mt-1 text-xs text-mute">{KIND_HINT[day.kind]}</p>
          </div>

          <div>
            <span className="text-sm font-bold">Sleep in</span>
            <DestinationSearch value={asDestination(day.sleepIn)} onChange={(d) => onChange({ sleepIn: d ? { city: d.city, country: d.country } : null })} />
            <p className="mt-1 text-xs text-mute">{day.sleepIn ? "Booked a hotel? Add it on the next screen." : "Empty: the same place as the night before."}</p>
          </div>

          {day.kind !== "auto" && (
            <div>
              <span className="text-sm font-bold">{day.kind === "travel" ? "Stops or sights on the way" : "Going to"}</span>
              <ChipsInput label="Going to" values={day.goingTo} max={8} onChange={(goingTo) => onChange({ goingTo })} placeholder={day.kind === "day_trip" ? "e.g. Dolomites, Seceda" : "Areas or places, e.g. Asakusa"} />
            </div>
          )}

          {day.kind === "travel" && (
            <div>
              <span className="text-sm font-bold">Passing through</span>
              <ChipsInput label="Passing through" values={day.passingThrough} max={4} onChange={(passingThrough) => onChange({ passingThrough })} placeholder="Cities on the way, e.g. Verona" />
            </div>
          )}

          <div>
            <span className="text-sm font-bold">Getting around</span>
            <Segmented label="Getting around" small options={AROUND_OPTIONS} value={day.getAround} onChange={(getAround) => onChange({ getAround })} />
          </div>

          <label className="block">
            <span className="text-sm font-bold">
              Note for Jom <span className="font-medium text-mute">(optional)</span>
            </span>
            <input
              value={day.note}
              maxLength={300}
              onChange={(e) => onChange({ note: e.target.value })}
              placeholder="e.g. sunrise at Seceda if the weather is good"
              className="mt-1 h-12 w-full rounded-xl bg-mist px-3 text-base outline-none ring-1 ring-line focus:ring-2 focus:ring-forest md:text-sm"
            />
          </label>
        </div>

        <div className="mt-5 flex gap-2">
          {canRemove && (
            <button type="button" onClick={onRemove} className="flex h-12 items-center gap-1.5 rounded-[14px] px-4 text-sm font-bold text-mute ring-1 ring-line hover:text-ink">
              <Trash2 className="size-4" /> Remove day
            </button>
          )}
          <button type="button" onClick={onClose} className="h-12 flex-1 rounded-[14px] bg-forest font-extrabold text-lime">
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
