"use client";

import { useState, useTransition } from "react";
import { Bookmark, MapPinPlus, Search } from "lucide-react";
import { searchPlaces } from "@/app/saved-actions";
import type { Place } from "@/lib/domain/schemas";
import { Spinner } from "@/components/ui/Spinner";
import type { PaidEdit } from "./AiEdit";
import { PlaceIcon } from "./PlaceIcon";

export type SavedForTrip = { place: Place; tip?: string; city: string };

/**
 * "Add a place": pick one of your saved places or search the map in this
 * day's city, then Claude fits it into the day (1 AI edit, confirmed first).
 */
export function AddPlace({
  day,
  city,
  country,
  saved,
  disabled,
  onAdd,
}: {
  day: number;
  city: string;
  country: string;
  saved: SavedForTrip[];
  disabled: boolean;
  onAdd: (edit: PaidEdit) => void;
}) {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<"saved" | "search">(
    saved.length ? "saved" : "search",
  );
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Place[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [bestDay, setBestDay] = useState(false);
  const [searching, start] = useTransition();

  if (!open) {
    return (
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen(true)}
        className="flex items-center gap-2 rounded-2xl bg-card p-3 text-left text-sm font-semibold text-forest ring-1 ring-line disabled:opacity-50"
      >
        <MapPinPlus className="size-4" /> Add a place to Day {day}
        {saved.length > 0 && (
          <span className="rounded-full bg-lime px-2 py-0.5 text-[11px] font-extrabold">
            {saved.length} saved
          </span>
        )}
        <span className="ml-auto text-xs font-medium text-mute">1 AI edit</span>
      </button>
    );
  }

  const pick = (place: Place) => {
    onAdd({
      request: { kind: "add_place", place, day: bestDay ? undefined : day },
      label: `Add ${place.name} to ${bestDay ? "the day it fits best" : `Day ${day}`}`,
    });
    setOpen(false);
  };
  const list =
    tab === "saved"
      ? saved.map((s) => ({ place: s.place, sub: s.tip ?? s.place.area }))
      : (results ?? []).map((p) => ({ place: p, sub: p.area }));

  return (
    <section className="rounded-2xl bg-card p-3 ring-1 ring-line">
      <div className="flex items-center justify-between">
        <p className="flex items-center gap-2 text-sm font-bold text-forest">
          <MapPinPlus className="size-4" /> Add a place
        </p>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="text-sm font-bold text-mute"
        >
          Close
        </button>
      </div>
      <div className="mt-2 flex gap-1" role="tablist" aria-label="Where from">
        {(["saved", "search"] as const).map((t) => (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={tab === t}
            onClick={() => setTab(t)}
            className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold ${tab === t ? "bg-forest text-lime" : "ring-1 ring-line"}`}
          >
            {t === "saved" ? (
              <Bookmark className="size-3.5" />
            ) : (
              <Search className="size-3.5" />
            )}
            {t === "saved" ? `Saved (${saved.length})` : `Search ${city}`}
          </button>
        ))}
      </div>

      {tab === "search" && (
        <form
          className="mt-2 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            setError(null);
            start(async () => {
              const r = await searchPlaces(city, country, query);
              setResults(r.places ?? []);
              if (r.error) setError(r.error);
            });
          }}
        >
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            maxLength={100}
            placeholder="Name of a place, or what you want (rooftop bar)"
            aria-label={`Search places in ${city}`}
            className="h-11 min-w-0 flex-1 rounded-xl bg-mist px-3 text-sm outline-none ring-1 ring-line focus:ring-2 focus:ring-forest"
          />
          <button
            type="submit"
            disabled={query.trim().length < 2 || searching}
            className="grid h-11 w-12 shrink-0 place-items-center rounded-xl bg-lime text-forest disabled:opacity-50"
            aria-label="Search"
          >
            {searching ? (
              <Spinner className="size-5" />
            ) : (
              <Search className="size-5" />
            )}
          </button>
        </form>
      )}

      <ul className="mt-2 max-h-80 space-y-1 overflow-y-auto">
        {list.map(({ place, sub }) => (
          <li key={place.providerPlaceId}>
            <button
              type="button"
              onClick={() => pick(place)}
              className="flex w-full items-center gap-3 rounded-xl p-2 text-left hover:bg-mist"
            >
              <PlaceIcon category={place.category} className="size-10" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-bold">
                  {place.name}
                </span>
                {sub && (
                  <span className="block truncate text-xs text-mute">
                    {sub}
                  </span>
                )}
              </span>
              <span className="text-xs font-bold text-lime-text">Add</span>
            </button>
          </li>
        ))}
        {tab === "saved" && saved.length === 0 && (
          <li className="p-2 text-sm text-mute">
            No saved places for this trip yet. Add some from the Add tab, or
            search here.
          </li>
        )}
        {tab === "search" && results?.length === 0 && !error && (
          <li className="p-2 text-sm text-mute">
            Nothing found. Try another name.
          </li>
        )}
        {error && <li className="p-2 text-sm text-coral-text">{error}</li>}
      </ul>

      <label className="mt-2 flex items-center gap-2 text-xs text-mute">
        <input
          type="checkbox"
          checked={bestDay}
          onChange={(e) => setBestDay(e.target.checked)}
          className="size-4 accent-forest"
        />
        Let Jom pick the day it fits best
      </label>
    </section>
  );
}
