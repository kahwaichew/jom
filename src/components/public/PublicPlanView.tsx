"use client";

import { useMemo, useState } from "react";
import { BedDouble } from "lucide-react";
import { DayChip, endOf, isRestaurant, RideCard, StopCard, TravelLeg } from "@/components/trip/day-parts";
import { dayColor } from "@/components/trip/day-colors";
import { PlanMap } from "@/components/trip/PlanMap";
import { planFromPublic } from "@/lib/public/convert";
import { rideDetail, rideRoute, ridesOn } from "@/lib/public/rides";
import type { PublicPlan } from "@/lib/public/types";

/** A public plan, day by day, with its map. Also the preview the owner sees before publishing. */
export function PublicPlanView({ plan: pub }: { plan: PublicPlan }) {
  const [day, setDay] = useState(1);
  // The day cards and the map take a private plan. Its dates are placeholders, never shown,
  // on the original weekdays (2 January 2000 was a Sunday) so closing times stay.
  const plan = useMemo(() => planFromPublic(pub, "", `2000-01-0${2 + pub.startWeekday}`), [pub]);
  // Hotels the author stayed in read as booked on the map.
  const mapPlan = useMemo(() => ({ ...plan, stays: plan.stays.map((s, i) => (pub.stays[i].hotel ? { ...s, booked: true } : s)) }), [plan, pub]);
  const current = plan.days.find((d) => d.day === day) ?? plan.days[0];
  // Hotels come first in the list, so one wins over a suggestion for the same night.
  const morning = pub.stays.find((s) => s.days.includes(current.day - 1));
  const tonight = pub.stays.find((s) => s.days.includes(current.day));
  const stay = tonight ?? morning;
  // Which leg a day belongs to, for links that differ by country.
  const starts = pub.legs.map((_, i) => 1 + pub.legs.slice(0, i).reduce((n, l) => n + l.days, 0));
  const leg = pub.legs[Math.max(0, starts.findLastIndex((n) => n <= current.day))];
  const last = current.stops.at(-1);
  const rides = ridesOn(pub.transport ?? [], current.day);
  const ridesBefore = (i: number) => rides.filter((r) => (r.at <= current.stops[i].start) && (i === 0 || r.at > current.stops[i - 1].start));
  const ridesAfter = rides.filter((r) => !last || r.at > last.start);
  const where = { country: leg.country, city: current.city ?? leg.city };
  return (
    <div className="mt-4 grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,440px)]">
      <div className="grid min-w-0 content-start gap-3">
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 py-1 md:mx-0 md:px-0" role="tablist" aria-label="Days">
          {plan.days.map((d) => (
            <DayChip key={d.day} label={`Day ${d.day}`} on={current.day === d.day} color={dayColor(d.day)} onClick={() => setDay(d.day)} />
          ))}
        </div>
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="text-lg font-extrabold">{current.theme || `Day ${current.day}`}</h2>
          {pub.legs.length > 1 && <span className="text-sm text-mute">{where.city}</span>}
        </div>
        {stay && (
          <p className="flex items-center gap-3 rounded-2xl bg-lime-soft p-3 ring-1 ring-[#dcefa8]">
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-forest text-lime">
              <BedDouble className="size-5" />
            </span>
            <span>
              <b className="block">
                {stay.hotel ? "Stayed at" : "Stay near"} {stay.areaName}
              </b>
              {stay.avgTravelMin > 0 && <span className="text-xs text-mute">About {stay.avgTravelMin} min to the stops nearby</span>}
            </span>
          </p>
        )}
        <ol className="grid gap-0">
          {current.stops.map((s, i) => {
            const prev = current.stops[i - 1];
            const here = ridesBefore(i);
            const from = prev ? endOf(prev) : morning && { location: morning.center, name: morning.areaName };
            return (
              <li key={s.id}>
                {here.map((r, n) => (
                  <RideCard key={n} mode={r.ride.mode} route={rideRoute(r.ride)} detail={rideDetail(r.ride, current.day)} />
                ))}
                {here.length === 0 && s.travelMin !== undefined && from ? (
                  <TravelLeg stop={s} label={prev ? undefined : `from ${morning!.areaName}`} from={from} to={endOf(s)} {...where} />
                ) : (
                  here.length === 0 && i > 0 && <div className="h-3" />
                )}
                <StopCard stop={s} index={i} country={leg.country} shared />
              </li>
            );
          })}
          {tonight && last && ridesAfter.length === 0 && current.returnMin !== undefined && (
            <li>
              <TravelLeg
                stop={{ travelMin: current.returnMin, travelMode: current.returnMode }}
                label={`back to ${tonight.areaName}`}
                from={endOf(last)}
                to={{ location: tonight.center, name: tonight.areaName }}
                {...where}
              />
            </li>
          )}
          {ridesAfter.map((r, n) => (
            <li key={`ride-${n}`}>
              <RideCard mode={r.ride.mode} route={rideRoute(r.ride)} detail={rideDetail(r.ride, current.day)} />
            </li>
          ))}
          {!last && rides.length === 0 && <li className="rounded-2xl bg-card p-4 text-sm text-mute ring-1 ring-line">A free day.</li>}
        </ol>
        {current.stops.some((s) => s.place.provider === "google" && isRestaurant(s) && s.place.rating !== undefined) && (
          <p className="-mt-1 text-right text-[11px] text-mute">Ratings from Google Maps</p>
        )}
      </div>
      {/* Below the day on phones, beside it on wide screens. */}
      <aside>
        <div className="xl:sticky xl:top-6">
          <PlanMap shared plan={mapPlan} selectedDay={current.day} providerLabel={`Day ${current.day}`} cooperative className="aspect-[4/3] xl:aspect-square" />
        </div>
      </aside>
    </div>
  );
}
