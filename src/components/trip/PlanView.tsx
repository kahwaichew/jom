"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { BedDouble, Bus, ChevronRight, Info, Plane, Ship, TrainFront } from "lucide-react";
import { quoteStay, requestEdit, toggleKeep } from "@/app/edit-actions";
import { ConfirmSheet } from "@/components/ui/ConfirmSheet";
import type { PendingEdit, Plan, PlanStop, Ticket } from "@/lib/domain/schemas";
import { shortDate } from "@/lib/format";
import { splitNotes } from "@/lib/plan-notes";
import { hotelTimes, openNightsAround, stayOfNight, staysToBook } from "@/lib/planner/hotel-days";
import { addDays } from "@/lib/planner/time";
import { DayChip, endOf, HotelTimeRow, isRestaurant, StopCard, TravelLeg } from "./day-parts";
import { AddPlace, type SavedForTrip } from "./AddPlace";
import { AddStay, AskGroupMenu, AskJom, EditBanner, type PaidEdit, StopMenu, UndoButton } from "./AiEdit";
import { dayColor } from "./day-colors";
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
  /** A group trip: stops get "Ask the group" (a free poll in the chat). */
  group?: boolean;
};

export function PlanView({ tripId, plan: fromServer, country, ticketLinks, providerLabel, tickets = [], initialDay = 1, mode, edit = null, canUndo = false, editConfirm, saved: savedPlaces = [], legs = [], group = false }: Props) {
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
  // Where the day starts (last night's stay) and ends (tonight's).
  const morningStay = stayOfNight(plan, current.day - 1);
  const tonightStay = stayOfNight(plan, current.day);
  const hotel = hotelTimes(plan, current.day, tickets);
  // Hotel prompts show only on days whose night isn't booked yet.
  const openNights = openNightsAround(plan, current.day);
  const suggested = staysToBook(plan);
  const toBook = suggested.find((s) => s.days.includes(current.day));
  // The map drops a suggestion once every night it was for is booked.
  const mapPlan: Plan = { ...plan, stays: plan.stays.filter((s) => s.booked || suggested.some((x) => x.areaName === s.areaName)) };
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
        <PlanMap plan={mapPlan} selectedDay={day} providerLabel={providerLabel} className="h-[68dvh] min-h-80 md:h-auto md:aspect-[4/3]" />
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

        {editConfirm && !previewing && openNights.length > 0 && (
          <AddStay
            key={openNights[0]}
            dates={plan.days.map((d) => d.date)}
            from={plan.days[openNights[0] - 1].date}
            to={addDays(plan.days[openNights[openNights.length - 1] - 1].date, 1)}
            disabled={busy || quoting}
            onAdd={addStay}
          />
        )}

        {toBook && (
          <Link
            href={`/trips/${tripId}/stay`}
            className="flex items-center gap-3 rounded-2xl bg-lime-soft p-3 ring-1 ring-[#dcefa8]"
          >
            <span className="grid size-10 place-items-center rounded-xl bg-forest text-lime">
              <BedDouble className="size-5" />
            </span>
            <span className="min-w-0 flex-1">
              <b className="block">Stay near {toBook.areaName}</b>
              <span className="text-xs text-mute">
                About {toBook.avgTravelMin} min to your Day {toBook.days[0]}
                {toBook.days.length > 1 ? ` to ${toBook.days[toBook.days.length - 1]}` : ""} stops
              </span>
            </span>
            <ChevronRight className="size-5 text-mute" />
          </Link>
        )}

        <ol className="grid gap-0">
          {hotel.leave && (
            <li>
              <HotelTimeRow kind="leave" time={hotel.leave} />
            </li>
          )}
          {current.stops.map((s, i) => {
            const prev = current.stops[i - 1];
            const here = ticketsBefore(s.start).filter((t) => !prev || t.departAt.slice(11) > prev.start);
            return (
              <li key={s.id}>
                {here.map((t) => <TicketCard key={t.departAt + t.from} ticket={t} />)}
                {i === 0 && here.length === 0 && s.kind !== "stay" && morningStay && s.travelMin !== undefined && (
                  <TravelLeg
                    stop={s}
                    label={hotel.leave ? undefined : `from ${stayLabel(morningStay)}`}
                    from={{ location: morningStay.center, name: morningStay.areaName }}
                    to={endOf(s)}
                    country={legCountry}
                    city={current.city ?? leg?.city}
                  />
                )}
                {i > 0 && here.length === 0 && s.travelMin !== undefined && <TravelLeg stop={s} from={endOf(prev)} to={endOf(s)} country={legCountry} city={current.city ?? leg?.city} />}
                <StopCard
                  stop={s}
                  index={i}
                  country={legCountry}
                  ticketUrl={previewing ? undefined : ticketLinks[s.id]}
                  badge={badgeFor(s)}
                  menu={
                    previewing || s.kind === "stay" ? undefined : editConfirm ? (
                      <StopMenu stop={s} plan={saved} disabled={busy} onEdit={setPaid} onKeep={keep} tripId={group ? tripId : undefined} />
                    ) : group && mode === "plan" ? (
                      <AskGroupMenu tripId={tripId} stop={s} />
                    ) : undefined
                  }
                />
              </li>
            );
          })}
          {tonightStay && current.returnMin !== undefined && current.stops.length > 0 && current.stops[current.stops.length - 1].kind !== "stay" && (
            <li>
              <TravelLeg
                stop={{ travelMin: current.returnMin, travelMode: current.returnMode, roadKm: current.returnKm }}
                label={hotel.back ? undefined : `back to ${stayLabel(tonightStay)}`}
                from={endOf(current.stops[current.stops.length - 1])}
                to={{ location: tonightStay.center, name: tonightStay.areaName }}
                country={legCountry}
                city={current.city ?? leg?.city}
              />
            </li>
          )}
          {hotel.back && (
            <li>
              <HotelTimeRow kind="back" time={hotel.back} />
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
        {current.stops.some((s) => s.place.provider === "google" && isRestaurant(s) && s.place.rating !== undefined) && (
          <p className="-mt-1 text-right text-[11px] text-mute">Ratings from Google Maps</p>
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
          <PlanMap plan={mapPlan} selectedDay={current.day} providerLabel={providerLabel} cooperative className="aspect-square" />
        </div>
      </aside>
    </div>
  );
}

const stayLabel = (s: Plan["stays"][number]) => (s.booked ? s.areaName : `your stay near ${s.areaName}`);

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
