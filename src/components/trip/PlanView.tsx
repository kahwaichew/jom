"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { BedDouble, Bus, CarTaxiFront, ChevronDown, ChevronRight, ExternalLink, Footprints, Info, LogIn, LogOut, Pin, Plane, Ship, Star, TrainFront } from "lucide-react";
import { quoteStay, requestEdit, toggleKeep } from "@/app/edit-actions";
import { ConfirmSheet } from "@/components/ui/ConfirmSheet";
import type { PendingEdit, Plan, PlanStop, Ticket } from "@/lib/domain/schemas";
import { shortDate } from "@/lib/format";
import { splitNotes } from "@/lib/plan-notes";
import { openInMapUrl } from "@/lib/maps/open-in-app";
import { providerIdForCountry } from "@/lib/maps/registry-rules";
import { type TravelMode, travelOptions } from "@/lib/maps/travel-options";
import { AddPlace, type SavedForTrip } from "./AddPlace";
import { AddStay, AskJom, EditBanner, type PaidEdit, StopMenu, UndoButton } from "./AiEdit";
import { dayColor } from "./day-colors";
import { PlaceIcon } from "./PlaceIcon";
import { PlanMap } from "./PlanMap";
import { SpotPhotos } from "./SpotPhotos";

type Props = {
  tripId: string;
  plan: Plan;
  country: string;
  ticketLinks: Record<string, string>;
  providerLabel: string;
  /** Trains, flights and buses the traveller booked: shown on their day, in time order. */
  tickets?: Ticket[];
  initialDay?: number;
  mode: "plan" | "map";
  /** AI edit in progress or waiting for review (plan mode). */
  edit?: PendingEdit | null;
  /** True when an earlier plan can be restored. */
  canUndo?: boolean;
  /** Cost sheet copy for 1 AI edit. Without it, AI edits are hidden. */
  editConfirm?: { title: string; detail: string; allowed: boolean };
  /** The traveller's saved places in this trip's cities that are not in the plan yet. */
  saved?: SavedForTrip[];
  /** The trip's cities with their first day, to search the right one. */
  legs?: { city: string; country: string; firstDay: number }[];
  /** Show Google photos on stop cards (needs the Google key; JOM_SPOT_PHOTOS=0 turns them off). */
  photos?: boolean;
};

export function PlanView({ tripId, plan: fromServer, country, ticketLinks, providerLabel, tickets = [], initialDay = 1, mode, edit = null, canUndo = false, editConfirm, saved: savedPlaces = [], legs = [], photos = false }: Props) {
  const [day, setDay] = useState<number | "all">(mode === "map" ? "all" : initialDay);
  const [paid, setPaid] = useState<PaidEdit | null>(null);
  const [editError, setEditError] = useState<string | null>(null);
  const [starting, startEdit] = useTransition();
  const [quoting, startQuote] = useTransition();
  // Adding a hotel: find it on the map first, so the cost sheet shows 1 or 5 AI edits.
  const addStay = (paidEdit: PaidEdit) =>
    startQuote(async () => {
      if (paidEdit.request.kind !== "add_stay") return;
      const q = await quoteStay(tripId, paidEdit.request.stay);
      if (q.error || !q.confirm) {
        setEditError(q.error ?? "Jom couldn't check that hotel.");
        return;
      }
      setEditError(null);
      const where = q.nearKm == null ? "Jom will re-plan those days around it." : q.units === 1 ? `It is ${q.nearKm} km from the area Jom suggested, so only small changes are needed.` : `It is ${q.nearKm} km from the area Jom suggested, so those days will be re-planned around it.`;
      setPaid({ ...paidEdit, label: `${paidEdit.label}. ${where}`, confirm: q.confirm });
    });
  // Keep is free and shown at once; the server catches up in the background.
  const [keptNow, setKeptNow] = useState<{ plan: Plan; kept: Record<string, boolean> }>({ plan: fromServer, kept: {} });
  if (keptNow.plan !== fromServer) setKeptNow({ plan: fromServer, kept: {} });
  const [, startKeep] = useTransition();
  const kept = keptNow.plan === fromServer ? keptNow.kept : {};
  const saved: Plan = Object.keys(kept).length
    ? { ...fromServer, days: fromServer.days.map((d) => ({ ...d, stops: d.stops.map((s) => (s.id in kept ? { ...s, kept: kept[s.id] || undefined } : s)) })) }
    : fromServer;
  const keep = (stopId: string, next: boolean) => {
    setKeptNow((cur) => ({ plan: cur.plan, kept: { ...cur.kept, [stopId]: next } }));
    startKeep(async () => {
      const r = await toggleKeep(tripId, stopId, next);
      if (r.error) {
        setEditError(r.error);
        setKeptNow((cur) => {
          const rest = { ...cur.kept };
          delete rest[stopId];
          return { plan: cur.plan, kept: rest };
        });
      }
    });
  };
  // While an edit waits for review, the plan shows the proposal.
  const previewing = mode === "plan" && edit?.status === "ready" && edit.proposal ? edit : null;
  const plan = previewing?.proposal ?? saved;
  const busy = Boolean(edit && edit.status !== "failed");
  const current = plan.days.find((d) => d.day === day) ?? plan.days[0];
  const leg = legs.findLast((l) => l.firstDay <= current.day) ?? legs[0];
  // Where the day starts (last night's stay) and ends (tonight's). The card shows tonight's, or last night's on the last day.
  const morningStay = plan.stays.find((s) => s.days.includes(current.day - 1));
  const tonightStay = plan.stays.find((s) => s.days.includes(current.day));
  const stay = tonightStay ?? morningStay ?? plan.stays[0];
  const notes = splitNotes(plan);
  const dayNotes = notes.byDay.get(current.day) ?? [];
  const multiCity = new Set(plan.days.map((d) => d.city).filter(Boolean)).size > 1;
  const dayTickets = tickets.filter((t) => t.departAt.slice(0, 10) === current.date).sort((a, b) => a.departAt.localeCompare(b.departAt));
  const before = previewing && previewing.days.includes(current.day) ? saved.days.find((d) => d.day === current.day) : undefined;
  const beforeStops = new Map((before?.stops ?? []).map((s) => [s.place.providerPlaceId, s]));
  const badgeFor = (s: PlanStop): "new" | "retimed" | undefined => {
    if (!before) return undefined;
    const was = beforeStops.get(s.place.providerPlaceId);
    if (!was) return "new";
    return was.start !== s.start || was.end !== s.end ? "retimed" : undefined;
  };
  const removed = before ? before.stops.filter((s) => !current.stops.some((x) => x.place.providerPlaceId === s.place.providerPlaceId)) : [];
  const confirmEdit = () =>
    startEdit(async () => {
      if (!paid) return;
      const r = await requestEdit(tripId, paid.request);
      setEditError(r.error ?? null);
      setPaid(null);
    });
  const legCountry = leg?.country ?? country;
  const ticketsBefore = (start: string | null) => dayTickets.filter((t) => start === null || t.departAt.slice(11) <= start);

  const dayChips = (
    <div className="-mx-4 flex gap-2 overflow-x-auto px-4 py-1 md:mx-0 md:px-0" role="tablist" aria-label="Days">
      {mode === "map" && (
        <DayChip label="All" on={day === "all"} color="#0e3b2e" onClick={() => setDay("all")} />
      )}
      {plan.days.map((d) => (
        <DayChip key={d.day} label={`Day ${d.day}`} on={day === d.day} color={dayColor(d.day)} onClick={() => setDay(d.day)} />
      ))}
    </div>
  );

  if (mode === "map") {
    return (
      <div className="mt-4 grid gap-3">
        {dayChips}
        <PlanMap plan={plan} selectedDay={day} providerLabel={providerLabel} className="h-[68dvh] min-h-80 md:h-auto md:aspect-[4/3]" />
      </div>
    );
  }

  return (
    <div className="mt-4 grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,440px)]">
      <div className="grid content-start gap-3">
        {edit && <EditBanner tripId={tripId} edit={edit} />}
        {editError && <p className="rounded-xl bg-mist p-3 text-sm font-semibold text-coral-text ring-1 ring-line">{editError}</p>}
        {dayChips}
        <div className="flex items-baseline justify-between">
          <h2 className="text-lg font-extrabold">{current.theme || `Day ${current.day}`}</h2>
          <span className="text-sm text-mute">
            {multiCity && current.city ? `${current.city} · ` : ""}
            {shortDate(current.date)}
          </span>
        </div>

        {editConfirm && !previewing && <AddStay dates={plan.days.map((d) => d.date)} day={current.day} disabled={busy || quoting} onAdd={addStay} />}

        {stay && (
          <Link
            href={`/trips/${tripId}/stay`}
            className="flex items-center gap-3 rounded-2xl bg-lime-soft p-3 ring-1 ring-[#dcefa8]"
          >
            <span className="grid size-10 place-items-center rounded-xl bg-forest text-lime">
              <BedDouble className="size-5" />
            </span>
            <span className="min-w-0 flex-1">
              <b className="block">{stay.booked ? `Your stay: ${stay.areaName}` : `Stay near ${stay.areaName}`}</b>
              <span className="text-xs text-mute">
                {stay.booked && !stay.avgTravelMin
                  ? `Booked · nights of Day ${stay.days[0]}${stay.days.length > 1 ? ` to ${stay.days[stay.days.length - 1]}` : ""}`
                  : `About ${stay.avgTravelMin} min to your Day ${stay.days[0]} to ${stay.days[stay.days.length - 1]} stops`}
              </span>
            </span>
            <ChevronRight className="size-5 text-mute" />
          </Link>
        )}

        <ol className="grid gap-0">
          {current.stops.map((s, i) => {
            const prev = current.stops[i - 1];
            const here = ticketsBefore(s.start).filter((t) => !prev || t.departAt.slice(11) > prev.start);
            return (
              <li key={s.id}>
                {here.map((t) => <TicketCard key={t.departAt + t.from} ticket={t} />)}
                {i === 0 && here.length === 0 && s.kind !== "stay" && morningStay && s.travelMin !== undefined && (
                  <TravelLeg
                    stop={s}
                    label={`from ${stayLabel(morningStay)}`}
                    from={{ location: morningStay.center, name: morningStay.areaName }}
                    to={endOf(s)}
                    country={legCountry}
                  />
                )}
                {i > 0 && here.length === 0 && s.travelMin !== undefined && <TravelLeg stop={s} from={endOf(prev)} to={endOf(s)} country={legCountry} />}
                <StopCard
                  stop={s}
                  index={i}
                  country={legCountry}
                  photos={photos}
                  ticketUrl={previewing ? undefined : ticketLinks[s.id]}
                  badge={badgeFor(s)}
                  menu={
                    editConfirm && !previewing && s.kind !== "stay" ? (
                      <StopMenu stop={s} plan={saved} disabled={busy} onEdit={setPaid} onKeep={keep} />
                    ) : undefined
                  }
                />
              </li>
            );
          })}
          {tonightStay && current.returnMin !== undefined && current.stops.length > 0 && current.stops[current.stops.length - 1].kind !== "stay" && (
            <li>
              <TravelLeg
                stop={{ travelMin: current.returnMin, travelMode: current.returnMode }}
                label={`back to ${stayLabel(tonightStay)}`}
                from={endOf(current.stops[current.stops.length - 1])}
                to={{ location: tonightStay.center, name: tonightStay.areaName }}
                country={legCountry}
              />
            </li>
          )}
          {dayTickets
            .filter((t) => current.stops.length === 0 || t.departAt.slice(11) > current.stops[current.stops.length - 1].start)
            .map((t) => (
              <li key={t.departAt + t.from}>
                <TicketCard ticket={t} />
              </li>
            ))}
          {removed.length > 0 && (
            <li className="mt-2 rounded-2xl border border-dashed border-line bg-card p-3 text-sm text-mute">
              Taken off this day: {removed.map((s) => s.place.name).join(", ")}
            </li>
          )}
          {current.stops.length === 0 && dayTickets.length === 0 && (
            <li className="rounded-2xl bg-card p-4 text-sm text-mute ring-1 ring-line">A free day. Add saved places or explore nearby.</li>
          )}
        </ol>
        {current.stops.some((s) => s.place.provider === "google") && (
          <p className="-mt-1 text-right text-[11px] text-mute">Photos and ratings from Google Maps</p>
        )}

        {editConfirm && !previewing && (
          <>
            <AskJom day={current.day} disabled={busy} onAsk={setPaid} />
            <AddPlace
              day={current.day}
              city={leg?.city ?? current.city ?? ""}
              country={leg?.country ?? country}
              saved={savedPlaces.filter((s) => !leg || s.city.toLowerCase() === leg.city.toLowerCase())}
              disabled={busy}
              onAdd={setPaid}
            />
            {canUndo && (
              <div className="flex justify-end">
                <UndoButton tripId={tripId} disabled={busy} />
              </div>
            )}
          </>
        )}

        {dayNotes.length > 0 && (
          <section className="rounded-2xl bg-mist p-3 text-sm ring-1 ring-line">
            <h3 className="mb-1 flex items-center gap-2 font-bold text-forest">
              <Info className="size-4" /> Good to know on Day {current.day}
            </h3>
            <ul className="list-disc space-y-1 pl-5 text-ink">
              {dayNotes.map((w) => (
                <li key={w}>{w}</li>
              ))}
            </ul>
          </section>
        )}

      </div>

      {paid && editConfirm && (
        <ConfirmSheet
          title={(paid.confirm ?? editConfirm).title}
          detail={(paid.confirm ?? editConfirm).detail}
          footnote="You see the changes before anything is saved. If the edit fails or changes nothing, it is not counted."
          allowed={(paid.confirm ?? editConfirm).allowed}
          pending={starting}
          onCancel={() => setPaid(null)}
          onConfirm={confirmEdit}
        >
          <p className="mt-2 rounded-xl bg-mist p-3 text-sm font-semibold ring-1 ring-line">{paid.label}</p>
        </ConfirmSheet>
      )}

      <aside className="hidden xl:block">
        <div className="sticky top-6">
          <PlanMap plan={plan} selectedDay={current.day} providerLabel={providerLabel} cooperative className="aspect-square" />
        </div>
      </aside>
    </div>
  );
}

function DayChip({ label, on, color, onClick }: { label: string; on: boolean; color: string; onClick: () => void }) {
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

const stayLabel = (s: Plan["stays"][number]) => (s.booked ? s.areaName : `your stay near ${s.areaName}`);

const endOf = (s: PlanStop) => ({ location: s.place.location, name: s.place.name, placeId: s.place.provider === "google" ? s.place.providerPlaceId : undefined });

const MODE = {
  walk: { Icon: Footprints, how: "walk", label: "Walk" },
  transit: { Icon: Bus, how: "by metro or bus", label: "Public transport + walk" },
  taxi: { Icon: CarTaxiFront, how: "by taxi or ride-hailing", label: "Taxi, ride-hailing or drive" },
} satisfies Record<TravelMode, unknown>;

/**
 * One leg of the day: the way the plan goes, and, on tap, the other ways with
 * rough minutes and a link to real directions, so the traveller can choose.
 */
function TravelLeg({
  stop,
  label,
  from,
  to,
  country,
}: {
  stop: Pick<PlanStop, "travelMin" | "travelMode">;
  label?: string;
  from?: { location: PlanStop["place"]["location"]; name: string; placeId?: string };
  to?: { location: PlanStop["place"]["location"]; name: string; placeId?: string };
  country?: string;
}) {
  const [open, setOpen] = useState(false);
  const mode = stop.travelMode ?? "transit";
  const { Icon, how } = MODE[mode];
  const options = from && to && country ? travelOptions(from, to, { mode: stop.travelMode, minutes: stop.travelMin }, country) : [];
  const others = options.filter((o) => !o.picked);
  const pickedUrl = options.find((o) => o.picked)?.url;
  return (
    <div className="ml-[22px] border-l-2 border-dashed border-line py-1.5 pl-4 text-xs text-mute">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="inline-flex items-center gap-2">
          <Icon className="size-3.5" /> {stop.travelMin} min {how}
          {label ? ` ${label}` : ""}
        </span>
        {pickedUrl && (
          <a href={pickedUrl} target="_blank" rel="noopener" className="font-bold text-forest">
            Directions
          </a>
        )}
        {others.length > 0 && (
          <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="inline-flex items-center gap-0.5 font-bold text-forest">
            Other ways <ChevronDown className={`size-3.5 transition-transform ${open ? "rotate-180" : ""}`} />
          </button>
        )}
      </div>
      {open && (
        <div className="mt-1.5 rounded-xl bg-card p-2 ring-1 ring-line">
          <ul className="grid gap-1">
            {options.map((o) => {
              const M = MODE[o.mode];
              return (
                <li key={o.mode} className="flex items-center gap-2 text-ink">
                  <M.Icon className="size-3.5 shrink-0 text-mute" />
                  <span className="min-w-0 flex-1">
                    {M.label}: {o.picked ? `${o.minutes} min` : `about ${o.minutes} min`}
                    {o.picked && <span className="font-bold text-lime-text"> · in your plan</span>}
                  </span>
                  {o.url && (
                    <a href={o.url} target="_blank" rel="noopener" className="inline-flex items-center gap-0.5 font-bold text-forest">
                      Directions <ExternalLink className="size-3" />
                    </a>
                  )}
                </li>
              );
            })}
          </ul>
          <p className="mt-1.5 text-[11px] text-mute">Rough times from distance. Directions shows real routes, times and fares.</p>
        </div>
      )}
    </div>
  );
}

function StopCard({
  stop,
  index,
  country,
  photos,
  ticketUrl,
  badge,
  menu,
}: {
  stop: PlanStop;
  index: number;
  country: string;
  photos?: boolean;
  ticketUrl?: string;
  /** In an edit preview: a stop the edit added or moved, or one with new times. */
  badge?: "new" | "retimed";
  menu?: React.ReactNode;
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
            {stop.place.name} {stop.place.localName && <span className="font-semibold">{stop.place.localName}</span>}
          </h3>
          {menu}
        </div>
        <p className="text-xs text-mute">
          {stop.start} to {stop.end}
          {stop.kind === "meal" && ` · ${toMinutes(stop.start) < 15 * 60 ? "lunch" : "dinner"}`}
          {badge === "retimed" && <span className="font-bold text-lime-text"> · new time</span>}
          {stop.place.closes && stop.place.closes !== "23:59" && ` · closes ${stop.place.closes}`}
          {stop.hoursChecked === false && <span className="font-bold text-coral-text"> · check before you go</span>}
        </p>
        {stop.kind !== "stay" && <PlaceFacts place={stop.place} />}
        {stop.note && <p className="mt-1 text-sm">{stop.note}</p>}
        {stop.kind === "meal" && stop.dishes && stop.dishes.length > 0 && <Dishes dishes={stop.dishes} place={stop.place.name} country={country} />}
        {photos && stop.kind !== "stay" && stop.place.provider === "google" && (
          <SpotPhotos placeId={stop.place.providerPlaceId} name={stop.place.name} />
        )}
        <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
          {stop.kind === "stay" ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-forest px-2 py-0.5 font-bold text-lime">
              <BedDouble className="size-3" /> Your booking
            </span>
          ) : (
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

const TICKET_LABEL = { train: "Train", flight: "Flight", bus: "Bus", ferry: "Ferry" } as const;

/** A booked train, flight, bus or ferry, in the day's timeline. */
function TicketCard({ ticket }: { ticket: Ticket }) {
  const Icon = ticket.mode === "flight" ? Plane : ticket.mode === "train" ? TrainFront : ticket.mode === "ferry" ? Ship : Bus;
  return (
    <div className="my-2 flex items-center gap-3 rounded-2xl bg-forest p-3 text-white">
      <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-lime text-forest">
        <Icon className="size-5" />
      </span>
      <span className="min-w-0 flex-1">
        <b className="block truncate">
          {TICKET_LABEL[ticket.mode]}: {ticket.from} to {ticket.to}
        </b>
        <span className="text-xs text-white/75">
          Departs {ticket.departAt.slice(11)}
          {ticket.arriveAt ? ` · arrives ${ticket.arriveAt.slice(0, 10) === ticket.departAt.slice(0, 10) ? ticket.arriveAt.slice(11) : `${ticket.arriveAt.slice(11)} on ${shortDate(ticket.arriveAt.slice(0, 10))}`}` : ""} · booked
        </span>
      </span>
    </div>
  );
}
