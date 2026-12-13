import { Suspense } from "react";
import { Bookmark, Check, Loader2, Sparkles, Star } from "lucide-react";
import { AutoRefresh } from "@/components/trip/AutoRefresh";
import { PlaceIcon } from "@/components/trip/PlaceIcon";
import { TripHeader, TripTabs } from "@/components/trip/TripHeader";
import { CardSkeleton } from "@/components/ui/Skeleton";
import { spotListModel, type SpotRow } from "@/lib/spots/list";
import { loadCityPools } from "@/lib/spots/load";
import { loadOwnTrip } from "@/lib/trips/load";
import type { Spot } from "@/lib/spots/types";

export default function TripSpotsPage({ params }: PageProps<"/trips/[id]/spots">) {
  return (
    <Suspense fallback={<CardSkeleton className="h-96" />}>
      <TripSpots params={params} />
    </Suspense>
  );
}

async function TripSpots({ params }: { params: PageProps<"/trips/[id]/spots">["params"] }) {
  const { id } = await params;
  const trip = await loadOwnTrip(id);
  const { city, country } = trip.preferences;
  const pool = (await loadCityPools([{ city, country }])).get({ city, country });
  const building = !pool || pool.status === "building";
  const list = spotListModel(pool?.spots ?? [], trip.plan);

  return (
    <>
      <TripHeader trip={trip} />
      <TripTabs tripId={trip.id} active="spots" />
      {(building || trip.status === "generating") && <AutoRefresh everyMs={3000} />}

      <p className="mt-4 text-sm text-mute">
        Famous spots, places to eat and day trips in {city}. Ticked ones are in your plan. Soon you can tick more and Jom fits them into the
        best day for one AI edit.
      </p>

      <Group title="Your saved places" icon={<Bookmark className="size-4" />}>
        <p className="rounded-2xl border-2 border-dashed border-line p-4 text-sm text-mute">
          Places you save for this country will show here, on top. Saving from links and screenshots is coming next.
        </p>
      </Group>

      {building && (
        <section className="mt-4 flex items-center gap-3 rounded-2xl bg-lime-soft p-4 text-sm font-bold text-lime-text">
          <Loader2 className="size-5 shrink-0 animate-spin" />
          Finding famous spots, places to eat and day trips in {city} and checking each one on the map…
        </section>
      )}
      {pool?.status === "failed" && list.planned === 0 && (
        <p className="mt-4 rounded-2xl bg-coral-soft p-4 text-sm text-coral-text">Jom could not list spots for {city} right now. It will try again later.</p>
      )}

      {list.dayTrips.length > 0 && (
        <Group title="Day trips" count={list.dayTrips.length}>
          <Rows rows={list.dayTrips} />
        </Group>
      )}
      {list.spots.length > 0 && (
        <Group title="Spots" count={list.spots.length}>
          <Rows rows={list.spots} />
        </Group>
      )}
      {list.food.length > 0 && (
        <Group title="Famous places to eat" count={list.food.length}>
          <Rows rows={list.food} />
        </Group>
      )}
    </>
  );
}

function Group({ title, count, icon, children }: { title: string; count?: number; icon?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="mt-6">
      <h2 className="mb-2 flex items-center gap-1.5 text-sm font-bold text-mute">
        {icon}
        {title}
        {count !== undefined && <span className="font-normal">· {count}</span>}
      </h2>
      {children}
    </section>
  );
}

function Rows({ rows }: { rows: SpotRow[] }) {
  return (
    <ul className="grid gap-2 md:grid-cols-2">
      {rows.map(({ spot, inPlan, days }) => (
        <li key={spot.place.providerPlaceId} className="flex items-start gap-3 rounded-2xl bg-card p-3 shadow-[0_0_0_1px_var(--color-line)]">
          <span
            role="checkbox"
            aria-checked={inPlan}
            aria-disabled="true"
            aria-label={inPlan ? `${spot.place.name} is in your plan` : `${spot.place.name} is not in your plan`}
            title="Adding and removing spots arrives with AI edits"
            className={`mt-0.5 grid size-6 shrink-0 cursor-not-allowed place-items-center rounded-md border-2 ${inPlan ? "border-forest bg-forest text-lime" : "border-line bg-card"}`}
          >
            {inPlan && <Check className="size-4" strokeWidth={3} />}
          </span>
          <PlaceIcon category={spot.place.category} className="size-10" />
          <div className="min-w-0 flex-1">
            <p className="font-bold leading-tight">
              {spot.place.name}
              {spot.place.localName && spot.place.localName !== spot.place.name && (
                <span className="ml-1.5 font-normal text-mute">{spot.place.localName}</span>
              )}
            </p>
            {spot.why && <p className="mt-0.5 text-sm text-mute">{spot.why}</p>}
            <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-mute">
              {spot.place.rating !== undefined && (
                <span className="inline-flex items-center gap-0.5">
                  <Star className="size-3 fill-current text-day-4" />
                  {spot.place.rating.toFixed(1)}
                  {spot.place.reviewCount !== undefined && ` (${spot.place.reviewCount.toLocaleString("en")})`}
                </span>
              )}
              {visitLabel(spot) && <span>{visitLabel(spot)}</span>}
              {spot.bestTime && spot.bestTime !== "any" && <span>Best {BEST_TIME[spot.bestTime]}</span>}
              {inPlan && days.length > 0 && (
                <span className="rounded-full bg-lime-soft px-2 py-0.5 font-bold text-lime-text">Day {days.sort((a, b) => a - b).join(", ")}</span>
              )}
              {spot.source === "ai" && (
                <span className="inline-flex items-center gap-0.5" title="Suggested by AI and found on the map">
                  <Sparkles className="size-3" /> Famous
                </span>
              )}
            </p>
          </div>
        </li>
      ))}
    </ul>
  );
}

const BEST_TIME: Record<NonNullable<Spot["bestTime"]>, string> = {
  any: "any time",
  morning: "in the morning",
  afternoon: "in the afternoon",
  sunset: "at sunset",
  evening: "in the evening",
  night: "at night",
};

/** "Full day", "Half day" or "About 2 h", from the pool's travel knowledge. */
function visitLabel(spot: Spot): string | null {
  if (spot.length === "full_day") return "Full day";
  if (spot.length === "half_day") return "Half day";
  if (!spot.visitMin) return null;
  return spot.visitMin < 60 ? `About ${spot.visitMin} min` : `About ${Math.round(spot.visitMin / 30) / 2} h`;
}
