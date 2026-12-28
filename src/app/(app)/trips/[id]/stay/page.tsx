import { Suspense } from "react";
import { CardSkeleton } from "@/components/ui/Skeleton";
import { BedDouble, ExternalLink } from "lucide-react";
import { TripHeader } from "@/components/trip/TripHeader";
import { hotelLinks, searchName, type AffiliateIds } from "@/lib/booking/links";
import { tripLegs } from "@/lib/domain/schemas";
import { staysToBook } from "@/lib/planner/hotel-days";
import { loadTrip } from "@/lib/trips/load";
import { addDays } from "@/lib/planner/time";

export default function StayPage({ params }: PageProps<"/trips/[id]/stay">) {
  return (
    <Suspense fallback={<CardSkeleton className="h-96" />}>
      <Stay params={params} />
    </Suspense>
  );
}

async function Stay({ params }: { params: PageProps<"/trips/[id]/stay">["params"] }) {
  const { id } = await params;
  const { trip } = await loadTrip(id);
  const p = trip.preferences;
  // Only the nights without a booked hotel.
  const stays = trip.plan ? staysToBook(trip.plan) : [];
  const allBooked = stays.length === 0 && Boolean(trip.plan?.stays.some((s) => s.booked));
  const legs = tripLegs(p);

  return (
    <>
      <TripHeader trip={trip} backHref={`/trips/${trip.id}`} />
      <h2 className="mt-6 text-2xl font-extrabold tracking-tight">Where to stay</h2>
      <p className="text-sm text-mute">
        {allBooked ? "Your hotel is booked for every night of this trip." : "Picked from where your stops are, so you spend less time travelling."}
      </p>

      <div className="mt-4 grid gap-4 md:grid-cols-2">
        {stays.map((s, i) => {
          const firstDay = s.days[0];
          const lastDay = s.days[s.days.length - 1];
          const leg = legs.findLast((l) => l.firstDay <= firstDay) ?? legs[0];
          const links = hotelLinks(
            {
              country: leg.country,
              city: leg.city,
              area: s.areaName,
              center: s.center,
              checkIn: addDays(p.startDate, firstDay - 1),
              nights: lastDay - firstDay + 1,
              adults: p.adults + p.elders,
              infants: p.infants,
            },
            process.env as AffiliateIds,
          );
          return (
            <section key={i} className="rounded-[18px] bg-card p-4 shadow-[0_0_0_1px_var(--color-line)]">
              <div className="flex items-center gap-3">
                <span className="grid size-11 place-items-center rounded-xl bg-forest text-lime">
                  <BedDouble className="size-5" />
                </span>
                <div>
                  <p className="text-xs font-bold text-lime-text">
                    {stays.length > 1 ? `Base ${i + 1} · ` : ""}{lastDay > firstDay ? `Days ${firstDay} to ${lastDay}` : `Day ${firstDay}`}
                  </p>
                  <h3 className="text-lg font-extrabold">Best area: {s.areaName}</h3>
                </div>
              </div>
              <p className="mt-2 text-sm">{s.blurb}</p>
              <p className="mt-1 text-xs text-mute">About {s.avgTravelMin} min on average to your stops.</p>
              {leg.country === "CN" && (
                <p className="mt-2 rounded-xl bg-lime-soft p-2 text-xs text-lime-text">
                  In mainland China, foreign passport holders can only stay at hotels licensed for foreign guests. Trip.com shows this on each hotel.
                </p>
              )}
              <div className="mt-3 grid grid-cols-2 gap-2">
                {links.map((l) => (
                  <a
                    key={l.partner}
                    href={l.url}
                    target="_blank"
                    rel="sponsored noopener"
                    className="flex h-11 items-center justify-center gap-1.5 rounded-xl text-sm font-bold text-forest ring-[1.5px] ring-line"
                  >
                    {l.label} <ExternalLink className="size-3.5" />
                  </a>
                ))}
              </div>
              {links.some((l) => l.wholeCity) && (
                <p className="mt-2 text-xs text-mute">
                  Agoda opens all of {leg.city}. Look for {searchName(s.areaName)} there.
                </p>
              )}
            </section>
          );
        })}
      </div>
      {!allBooked && (
        <p className="mt-4 text-center text-xs text-mute">Jom may earn a small commission from these links. Areas are chosen from your plan, never from commission.</p>
      )}
    </>
  );
}
