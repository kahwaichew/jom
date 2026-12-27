import { Suspense } from "react";
import { GuidePanel } from "@/components/trip/GuidePanel";
import { TripGroupSection } from "@/components/trip/TripGroupSection";
import { TripHeader, TripTabs } from "@/components/trip/TripHeader";
import { TripStatus } from "@/components/trip/TripStatus";
import { CardSkeleton } from "@/components/ui/Skeleton";
import { flightOrigin, guideVersion, staleness } from "@/lib/guide/model";
import { GUIDE_LANGS, GUIDE_NOT_SET_UP } from "@/lib/guide/types";
import { getGuideWriter } from "@/lib/guide/writer";
import { confirmCopy } from "@/lib/quota/quota";
import { guideStore, requestStores } from "@/lib/store";
import { loadTrip, unreadFor } from "@/lib/trips/load";

/** Writing a long trip's guide takes Claude up to a couple of minutes. */
export const maxDuration = 300;

export default function TripGuidePage({ params }: PageProps<"/trips/[id]/guide">) {
  return (
    <Suspense fallback={<CardSkeleton className="h-96" media={false} />}>
      <TripGuide params={params} />
    </Suspense>
  );
}

async function TripGuide({ params }: { params: PageProps<"/trips/[id]/guide">["params"] }) {
  const { id } = await params;
  const { trip, role, viewerId } = await loadTrip(id);
  const [written, unread] = await Promise.all([(await guideStore()).all(id), unreadFor(id, viewerId)]);
  const confirm = role === "owner" && written && getGuideWriter() ? confirmCopy("write_guide", await (await requestStores()).quota.snapshot(viewerId)) : undefined;
  return (
    <>
      <TripHeader trip={trip} group={<TripGroupSection tripId={trip.id} role={role} viewerId={viewerId} />} />
      <TripTabs tripId={trip.id} active="guide" chatUnread={unread} />
      {trip.status === "ready" && trip.plan ? (
        <GuidePanel
          tripId={trip.id}
          owner={role === "owner"}
          confirm={confirm}
          notSetUp={role === "owner" && !written ? GUIDE_NOT_SET_UP : undefined}
          flightFrom={flightOrigin(trip)}
          from={GUIDE_LANGS.map((l) => written?.[l.id]?.from).find(Boolean) ?? ""}
          versions={{ basic: guideVersion(trip, null), en: guideVersion(trip, written?.en ?? null), "zh-Hans": guideVersion(trip, written?.["zh-Hans"] ?? null) }}
          written={Object.fromEntries(GUIDE_LANGS.flatMap((l) => (written?.[l.id] ? [[l.id, { changes: staleness(trip, written[l.id]!) }]] : [])))}
        />
      ) : (
        <TripStatus trip={trip} />
      )}
    </>
  );
}
