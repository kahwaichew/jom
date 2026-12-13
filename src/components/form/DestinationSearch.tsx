"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Loader2, MapPin, Search, X } from "lucide-react";
import { chooseDestination, searchDestinations } from "@/app/destination-actions";
import type { Destination, DestinationSuggestion } from "@/lib/maps/destinations";

type Props = {
  value: Destination | null;
  onChange: (d: Destination | null) => void;
  invalid?: boolean;
  describedBy?: string;
};

const newToken = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : String(Math.random()).slice(2));

/**
 * "Where to?": type any city or region (Da Nang, Sabah, Kyoto) and pick it from
 * Google's suggestions. The pick sets the city and its country together.
 */
export function DestinationSearch({ value, onChange, invalid, describedBy }: Props) {
  const [query, setQuery] = useState("");
  const [items, setItems] = useState<DestinationSuggestion[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const token = useRef(newToken());
  const seq = useRef(0);
  const listId = useId();

  useEffect(() => {
    if (value || query.trim().length < 2) return;
    const mine = ++seq.current;
    const t = setTimeout(async () => {
      setLoading(true);
      const found = await searchDestinations(query, token.current).catch(() => []);
      if (mine !== seq.current) return;
      setItems(found);
      setActive(0);
      setOpen(true);
      setLoading(false);
    }, 250);
    return () => clearTimeout(t);
  }, [query, value]);

  const pick = async (s: DestinationSuggestion) => {
    setLoading(true);
    setError(null);
    const d = await chooseDestination(s.id, token.current).catch(() => null);
    setLoading(false);
    token.current = newToken();
    if (!d) return setError("Jom could not open that place. Try another spelling.");
    setOpen(false);
    setItems([]);
    onChange({ ...d, label: s.detail ? `${s.name}, ${s.detail}` : d.label });
  };

  if (value) {
    return (
      <div className="mt-1 flex h-12 items-center gap-2 rounded-xl bg-mist px-3 ring-1 ring-line">
        <MapPin className="size-4 shrink-0 text-forest" />
        <span className="min-w-0 flex-1 truncate font-semibold">{value.label}</span>
        <button
          type="button"
          aria-label="Change destination"
          className="grid size-8 place-items-center rounded-lg text-mute hover:bg-card"
          onClick={() => {
            onChange(null);
            setQuery(value.city);
          }}
        >
          <X className="size-4" />
        </button>
      </div>
    );
  }

  const showList = open && query.trim().length >= 2;
  return (
    <div className="relative mt-1">
      <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-mute" />
      <input
        required
        role="combobox"
        aria-expanded={showList}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={showList && items[active] ? `${listId}-${active}` : undefined}
        aria-invalid={invalid}
        aria-describedby={describedBy}
        value={query}
        autoComplete="off"
        onChange={(e) => {
          setQuery(e.target.value);
          setError(null);
        }}
        onFocus={() => items.length && setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={(e) => {
          if (!showList || items.length === 0) return;
          if (e.key === "ArrowDown") setActive((i) => (i + 1) % items.length);
          else if (e.key === "ArrowUp") setActive((i) => (i - 1 + items.length) % items.length);
          else if (e.key === "Enter") void pick(items[active]);
          else if (e.key === "Escape") setOpen(false);
          else return;
          e.preventDefault();
        }}
        placeholder="Search a city or region, e.g. Da Nang, Sabah"
        className="h-12 w-full rounded-xl bg-mist pl-9 pr-9 font-semibold outline-none ring-1 ring-line focus:ring-2 focus:ring-forest"
      />
      {loading && <Loader2 className="absolute right-3 top-1/2 size-4 -translate-y-1/2 animate-spin text-mute" />}
      {showList && (
        <ul id={listId} role="listbox" className="absolute z-20 mt-1 w-full overflow-hidden rounded-xl bg-card shadow-lg ring-1 ring-line">
          {items.length === 0 && !loading && <li className="px-3 py-2.5 text-sm text-mute">No matching city or region.</li>}
          {items.map((s, i) => (
            <li
              key={s.id}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => void pick(s)}
              onMouseEnter={() => setActive(i)}
              className={`flex cursor-pointer items-center gap-2 px-3 py-2.5 ${i === active ? "bg-lime-soft" : ""}`}
            >
              <MapPin className="size-4 shrink-0 text-mute" />
              <span className="font-semibold">{s.name}</span>
              {s.detail && <span className="truncate text-sm text-mute">{s.detail}</span>}
            </li>
          ))}
        </ul>
      )}
      {error && <p role="status" className="mt-1.5 text-sm font-semibold text-coral-text">{error}</p>}
    </div>
  );
}
