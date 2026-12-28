"use client";

import { BedDouble, Bus, Car, CarTaxiFront, ExternalLink, Footprints, House, LogIn, LogOut, Pin, Plane, Ship, Star, TrainFront, Utensils } from "lucide-react";
import type { PlanStop } from "@/lib/domain/schemas";
import { openInMapUrl } from "@/lib/maps/open-in-app";
import { providerIdForCountry } from "@/lib/maps/registry-rules";
import { directionsUrl, otherWays, type TravelMode } from "@/lib/maps/travel-options";
import type { HotelTime } from "@/lib/planner/hotel-days";
import { dayColor } from "./day-colors";
import { PlaceIcon } from "./PlaceIcon";

/** The pieces of a plan's day, shared by the trip page and public plans. */

export function DayChip({ label, on, color, onClick }: { label: string; on: boolean; color: string; onClick: () => void }) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={on}
      onClick={onClick}
      className="shrink-0 rounded-full px-3.5 py-1.5 text-sm font-bold"
      style={on ? { background: "#0e3b2e", color: "#c6f432" } : { boxShadow: `inset 0 0 0 1.5px ${color}`, background: "#fff" }}
    >
      {label}
    </button>
  );
}

export const endOf = (s: PlanStop) => ({ location: s.place.location, name: s.place.name, placeId: s.place.provider === "google" ? s.place.providerPlaceId : undefined });

const MODE = {
  walk: { Icon: Footprints, how: "walk", or: "walk" },
  transit: { Icon: Bus, how: "by metro or bus", or: "public transport and walking" },
  taxi: { Icon: CarTaxiFront, how: "by taxi or ride-hailing", or: "taxi" },
  drive: { Icon: Car, how: "drive", or: "drive" },
} satisfies Record<TravelMode, unknown>;

/**
 * One leg of the day, the way the plan goes, with a Directions link. When the
 * plan rides but the leg can also be walked, or done by public transport plus
 * walking, that option shows underneath with rough minutes.
 */
export function TravelLeg({
  stop,
  label,
  from,
  to,
  country,
  city,
}: {
  stop: Pick<PlanStop, "travelMin" | "travelMode" | "roadKm">;
  label?: string;
  from?: { location: PlanStop["place"]["location"]; name: string; placeId?: string };
  to?: { location: PlanStop["place"]["location"]; name: string; placeId?: string };
  country?: string;
  city?: string;
}) {
  const mode = stop.travelMode ?? "transit";
  const { Icon, how } = MODE[mode];
  const picked = from && to && country ? directionsUrl(from, to, mode, country) : undefined;
  const others = from && to && country ? otherWays(from, to, stop.travelMode, country, city ?? "", stop.roadKm) : [];
  return (
    <div className="ml-[22px] border-l-2 border-dashed border-line py-1.5 pl-4 text-xs text-mute">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="inline-flex items-center gap-2">
          <Icon className="size-3.5" /> {stop.travelMin} min {how}
          {label ? ` ${label}` : ""}
        </span>
        {picked && (
          <a href={picked} target="_blank" rel="noopener" className="font-bold text-forest">
            Directions
          </a>
        )}
      </div>
      {others.map((o) => {
        const M = MODE[o.mode];
        return (
          <div key={o.mode} className="mt-1 flex flex-wrap items-center gap-x-2">
            <span className="inline-flex items-center gap-2">
              <M.Icon className="size-3.5" /> Or {M.or}, about {o.minutes} min
            </span>
            {o.url && (
              <a href={o.url} target="_blank" rel="noopener" className="font-bold text-forest">
                Directions
              </a>
            )}
          </div>
        );
      })}
    </div>
  );
}

/** When to leave the booked hotel, or when the day gets back to it. A thin row, so it reads as the day's edge and not as a stop. */
export function HotelTimeRow({ kind, time }: { kind: "leave" | "back"; time: HotelTime }) {
  const Icon = kind === "leave" ? BedDouble : House;
  return (
    <div className="flex items-center gap-3 rounded-2xl bg-lime-soft px-3 py-2 text-sm ring-1 ring-[#dcefa8]">
      <span className="grid size-7 shrink-0 place-items-center rounded-full bg-forest text-lime" aria-hidden="true">
        <Icon className="size-3.5" />
      </span>
      <p className="min-w-0">
        <b>{kind === "leave" ? `Head out by ${time.at}` : `Back around ${time.at}`}</b>{" "}
        <span className="text-xs text-mute">
          {kind === "leave" ? "from" : "at"} {time.hotel}
        </span>
      </p>
    </div>
  );
}

const RIDE = {
  train: { Icon: TrainFront, name: "Train" },
  flight: { Icon: Plane, name: "Flight" },
  bus: { Icon: Bus, name: "Bus" },
  ferry: { Icon: Ship, name: "Ferry" },
  car: { Icon: Car, name: "Hired car" },
} as const;

/** A train, flight, bus, ferry or hired car in the day's timeline. */
export function RideCard({ mode, route, detail }: { mode: keyof typeof RIDE; route: string; detail: string }) {
  const { Icon, name } = RIDE[mode];
  return (
    <div className="my-2 flex items-center gap-3 rounded-2xl bg-forest p-3 text-white">
      <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-lime text-forest">
        <Icon className="size-5" />
      </span>
      <span className="min-w-0 flex-1">
        <b className="block break-words leading-tight">
          {name}
          {route && `: ${route}`}
        </b>
        <span className="text-xs text-white/75">{detail}</span>
      </span>
    </div>
  );
}

export function StopCard({
  stop,
  index,
  country,
  ticketUrl,
  badge,
  menu,
  shared = false,
}: {
  stop: PlanStop;
  index: number;
  country: string;
  ticketUrl?: string;
  /** In an edit preview: a stop the edit added or moved, or one with new times. */
  badge?: "new" | "retimed";
  menu?: React.ReactNode;
  /** On a public plan: nothing about where the stop came from, or about the reader's own dates. */
  shared?: boolean;
}) {
  const open = openInMapUrl(stop.place, country);
  return (
    <article
      className={`flex gap-3 rounded-2xl bg-card p-3 ${badge === "new" ? "shadow-[0_0_0_2px_var(--color-lime-text)]" : "shadow-[0_0_0_1px_var(--color-line)]"}`}
    >
      <span
        className="mt-3 grid size-7 shrink-0 place-items-center rounded-full text-xs font-extrabold text-white"
        style={{ background: dayColor(stop.day) }}
      >
        {index + 1}
      </span>
      {stop.kind === "stay" ? (
        <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-forest text-lime" aria-hidden="true">
          {stop.stayAction === "check_out" ? <LogOut className="size-5" /> : <LogIn className="size-5" />}
        </span>
      ) : (
        <PlaceIcon category={stop.place.category} />
      )}
      <div className="min-w-0 flex-1">
        <div className="flex items-start gap-2">
          <h3 className="min-w-0 flex-1 font-bold leading-tight">
            {stop.kind === "stay" && (stop.stayAction === "check_out" ? "Check out: " : "Check in: ")}
            {stop.place.name} {stop.place.localName && stop.place.localName !== stop.place.name && <span className="font-semibold">{stop.place.localName}</span>}
          </h3>
          {menu}
        </div>
        <p className="text-xs text-mute">
          {stop.start} to {stop.end}
          {stop.kind === "meal" && ` · ${toMinutes(stop.start) < 15 * 60 ? "lunch" : "dinner"}`}
          {badge === "retimed" && <span className="font-bold text-lime-text"> · new time</span>}
          {stop.place.closes && stop.place.closes !== "23:59" && ` · closes ${stop.place.closes}`}
          {stop.hoursChecked === false && !shared && <span className="font-bold text-coral-text"> · check before you go</span>}
        </p>
        {isRestaurant(stop) && <PlaceFacts place={stop.place} />}
        {stop.note && <p className="mt-1 text-sm">{stop.note}</p>}
        {stop.kind === "meal" && stop.dishes && stop.dishes.length > 0 && <Dishes dishes={stop.dishes} place={stop.place.name} country={country} />}
        {stop.inside && stop.inside.length > 0 && <Inside steps={stop.inside} place={stop.place.name} />}
        <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
          {stop.kind === "stay" ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-forest px-2 py-0.5 font-bold text-lime">
              <BedDouble className="size-3" /> Your booking
            </span>
          ) : shared ? null : (
            <span className={`rounded-full px-2 py-0.5 font-bold ${stop.origin === "saved" ? "bg-coral-soft text-coral-text" : "bg-lime-soft text-lime-text"}`}>
              {stop.origin === "saved" ? "From your saves" : "Suggested by Jom"}
            </span>
          )}
          {badge === "new" && <span className="rounded-full bg-forest px-2 py-0.5 font-bold text-lime">New in this edit</span>}
          {stop.kept && (
            <span className="inline-flex items-center gap-1 rounded-full bg-mist px-2 py-0.5 font-bold text-forest ring-1 ring-line">
              <Pin className="size-3" /> Kept
            </span>
          )}
          {ticketUrl && (
            <a href={ticketUrl} target="_blank" rel="sponsored noopener" className="inline-flex items-center gap-1 font-bold text-lime-text">
              Tickets on Klook <ExternalLink className="size-3" />
            </a>
          )}
          <a href={open.url} target="_blank" rel="noopener" className="inline-flex items-center gap-1 font-bold text-forest">
            Open in {open.app} <ExternalLink className="size-3" />
          </a>
        </div>
      </div>
    </article>
  );
}

/** What to do inside a long visit, in order, as Claude planned it. */
function Inside({ steps, place }: { steps: NonNullable<PlanStop["inside"]>; place: string }) {
  return (
    <ol aria-label={`What to do at ${place}`} className="mt-2 space-y-1.5 border-l-2 border-line pl-3 text-sm">
      {steps.map((s, i) => (
        <li key={i} className="flex gap-2.5">
          <span className="w-10 shrink-0 text-xs font-bold leading-5 tabular-nums text-mute">{s.start}</span>
          <span className="min-w-0">
            <span className="font-bold">
              {s.kind === "eat" && <Utensils className="mr-1 inline size-3.5 align-[-2px] text-coral-text" aria-label="Eat:" role="img" />}
              {s.name}
            </span>
            {s.note && <span className="block text-xs leading-snug text-mute">{s.note}</span>}
          </span>
        </li>
      ))}
    </ol>
  );
}

/** Ratings show for places to eat only (Chew's call): sights all rate about the same. */
export const isRestaurant = (s: PlanStop) => s.kind === "meal" || s.place.category === "food" || s.place.category === "cafe";

/** Rating, reviews and price from the map, when it has them. */
function PlaceFacts({ place }: { place: PlanStop["place"] }) {
  if (place.rating === undefined && place.priceLevel === undefined) return null;
  return (
    <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-xs text-mute">
      {place.rating !== undefined && (
        <span className="inline-flex items-center gap-0.5 font-bold text-ink">
          <Star className="size-3 fill-[#f5b400] text-[#f5b400]" aria-hidden="true" />
          {place.rating.toFixed(1)}
          <span className="sr-only"> out of 5</span>
        </span>
      )}
      {place.reviewCount !== undefined && <span>({compact(place.reviewCount)} reviews)</span>}
      {place.priceLevel !== undefined && <span>· {place.priceLevel === 0 ? "Free" : "$".repeat(place.priceLevel)}</span>}
    </p>
  );
}

const compact = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(n >= 10_000 ? 0 : 1)}k` : String(n));

/**
 * Dishes a restaurant is known for, as Claude named them. Map APIs do not label
 * photos by dish, so each one links to an image search for that dish there.
 */
function Dishes({ dishes, place, country }: { dishes: string[]; place: string; country: string }) {
  const search = (dish: string) =>
    providerIdForCountry(country) === "amap"
      ? `https://image.baidu.com/search/index?tn=baiduimage&word=${encodeURIComponent(`${place} ${dish}`)}`
      : `https://www.google.com/search?tbm=isch&q=${encodeURIComponent(`${dish} ${place}`)}`;
  return (
    <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs">
      <span className="font-bold text-ink">Known for:</span>
      {dishes.map((d) => (
        <a key={d} href={search(d)} target="_blank" rel="noopener" className="inline-flex items-center gap-1 rounded-full bg-mist px-2 py-0.5 font-semibold text-forest ring-1 ring-line" title={`See photos of ${d}`}>
          {d} <ExternalLink className="size-3" />
        </a>
      ))}
    </div>
  );
}

function toMinutes(hhmm: string) {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}
