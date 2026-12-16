"use client";

import Link from "next/link";
import { useState } from "react";
import { BedDouble, Bus, CarTaxiFront, ChevronRight, ExternalLink, Footprints, Info, Plane, Ship, Sparkles, TrainFront } from "lucide-react";
import type { Plan, PlanStop, Ticket } from "@/lib/domain/schemas";
import { shortDate } from "@/lib/format";
import { splitNotes } from "@/lib/plan-notes";
import { openInMapUrl } from "@/lib/maps/open-in-app";
import { dayColor } from "./day-colors";
import { PlaceIcon } from "./PlaceIcon";
import { PlanMap } from "./PlanMap";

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
};

export function PlanView({ tripId, plan, country, ticketLinks, providerLabel, tickets = [], initialDay = 1, mode }: Props) {
  const [day, setDay] = useState<number | "all">(mode === "map" ? "all" : initialDay);
  const current = plan.days.find((d) => d.day === day) ?? plan.days[0];
  const stay = plan.stays.find((s) => s.days.includes(current.day)) ?? plan.stays[0];
  const notes = splitNotes(plan);
  const dayNotes = notes.byDay.get(current.day) ?? [];
  const multiCity = new Set(plan.days.map((d) => d.city).filter(Boolean)).size > 1;
  const dayTickets = tickets.filter((t) => t.departAt.slice(0, 10) === current.date).sort((a, b) => a.departAt.localeCompare(b.departAt));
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
        <PlanMap plan={plan} selectedDay={day} providerLabel={providerLabel} className="aspect-square md:aspect-[4/3]" />
      </div>
    );
  }

  return (
    <div className="mt-4 grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,440px)]">
      <div className="grid content-start gap-3">
        {dayChips}
        <div className="flex items-baseline justify-between">
          <h2 className="text-lg font-extrabold">{current.theme || `Day ${current.day}`}</h2>
          <span className="text-sm text-mute">
            {multiCity && current.city ? `${current.city} · ` : ""}
            {shortDate(current.date)}
          </span>
        </div>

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
                {i > 0 && here.length === 0 && s.travelMin !== undefined && <TravelLeg stop={s} />}
                <StopCard stop={s} index={i} country={country} ticketUrl={ticketLinks[s.id]} />
              </li>
            );
          })}
          {dayTickets
            .filter((t) => current.stops.length === 0 || t.departAt.slice(11) > current.stops[current.stops.length - 1].start)
            .map((t) => (
              <li key={t.departAt + t.from}>
                <TicketCard ticket={t} />
              </li>
            ))}
          {current.stops.length === 0 && dayTickets.length === 0 && (
            <li className="rounded-2xl bg-card p-4 text-sm text-mute ring-1 ring-line">A free day. Add saved places or explore nearby.</li>
          )}
        </ol>

        <button
          type="button"
          disabled
          title="AI edits arrive in the next update"
          className="flex items-center gap-2 rounded-2xl bg-card p-3 text-left text-sm font-semibold text-lime-text ring-1 ring-line disabled:cursor-not-allowed"
        >
          <Sparkles className="size-4" /> Ask Jom: &quot;make Day {current.day} chiller&quot;
          <span className="ml-auto text-xs font-medium text-mute">1 AI edit · coming soon</span>
        </button>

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

        {notes.trip.length > 0 && (
          <details className="group rounded-2xl bg-card p-3 text-sm ring-1 ring-line">
            <summary className="flex cursor-pointer list-none items-center gap-2 font-bold text-forest">
              <Info className="size-4" /> For the whole trip ({notes.trip.length})
              <ChevronRight className="ml-auto size-4 text-mute transition-transform group-open:rotate-90" />
            </summary>
            <ul className="mt-2 list-disc space-y-1 pl-5">
              {notes.trip.map((w) => (
                <li key={w}>{w}</li>
              ))}
            </ul>
          </details>
        )}
      </div>

      <aside className="hidden xl:block">
        <div className="sticky top-6">
          <PlanMap plan={plan} selectedDay={current.day} providerLabel={providerLabel} className="aspect-square" />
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

function TravelLeg({ stop }: { stop: PlanStop }) {
  const Icon = stop.travelMode === "walk" ? Footprints : stop.travelMode === "taxi" ? CarTaxiFront : Bus;
  const how = stop.travelMode === "walk" ? "walk" : stop.travelMode === "taxi" ? "by taxi or ride-hailing" : "by metro or bus";
  return (
    <div className="ml-[22px] flex items-center gap-2 border-l-2 border-dashed border-line py-1.5 pl-4 text-xs text-mute">
      <Icon className="size-3.5" /> {stop.travelMin} min {how}
    </div>
  );
}

function StopCard({ stop, index, country, ticketUrl }: { stop: PlanStop; index: number; country: string; ticketUrl?: string }) {
  const open = openInMapUrl(stop.place, country);
  return (
    <article className="flex gap-3 rounded-2xl bg-card p-3 shadow-[0_0_0_1px_var(--color-line)]">
      <span
        className="mt-3 grid size-7 shrink-0 place-items-center rounded-full text-xs font-extrabold text-white"
        style={{ background: dayColor(stop.day) }}
      >
        {index + 1}
      </span>
      <PlaceIcon category={stop.place.category} />
      <div className="min-w-0 flex-1">
        <h3 className="font-bold leading-tight">
          {stop.place.name} {stop.place.localName && <span className="font-semibold">{stop.place.localName}</span>}
        </h3>
        <p className="text-xs text-mute">
          {stop.start} to {stop.end}
          {stop.kind === "meal" && ` · ${toMinutes(stop.start) < 15 * 60 ? "lunch" : "dinner"}`}
          {stop.place.closes && stop.place.closes !== "23:59" && ` · closes ${stop.place.closes}`}
          {stop.hoursChecked === false && <span className="font-bold text-coral-text"> · check before you go</span>}
        </p>
        {stop.note && <p className="mt-1 text-sm">{stop.note}</p>}
        <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
          <span className={`rounded-full px-2 py-0.5 font-bold ${stop.origin === "saved" ? "bg-coral-soft text-coral-text" : "bg-lime-soft text-lime-text"}`}>
            {stop.origin === "saved" ? "From your saves" : "Suggested by Jom"}
          </span>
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
