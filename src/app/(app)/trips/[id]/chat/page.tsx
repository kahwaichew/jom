import { Suspense } from "react";
import { ChatRoom, type ShareablePlace } from "@/components/trip/ChatRoom";
import { NotificationsPrompt } from "@/components/account/Notifications";
import { TripGroupSection } from "@/components/trip/TripGroupSection";
import { TripHeader, TripTabs } from "@/components/trip/TripHeader";
import { CardSkeleton } from "@/components/ui/Skeleton";
import { tripLegs } from "@/lib/domain/schemas";
import { getTripEditor } from "@/lib/llm/trip-editor";
import { confirmCopy } from "@/lib/quota/quota";
import { chatStore, groupStore, pollStore, requestStores, savedStore } from "@/lib/store";
import { loadTrip } from "@/lib/trips/load";

export default function TripChatPage({ params }: PageProps<"/trips/[id]/chat">) {
  return (
    <Suspense fallback={<CardSkeleton className="h-96" media={false} />}>
      <TripChat params={params} />
    </Suspense>
  );
}

async function TripChat({ params }: { params: PageProps<"/trips/[id]/chat">["params"] }) {
  const { id } = await params;
  const { trip, role, viewerId } = await loadTrip(id);
  const [members, messages, polls] = await Promise.all([
    (await groupStore()).members(trip.id).catch(() => []),
    (await chatStore()).list(trip.id).catch((e: unknown) => {
      console.error("[chat]", e instanceof Error ? e.message : e);
      return [];
    }),
    (await pollStore()).forTrip(trip.id).catch((e: unknown) => {
      console.error("[polls]", e instanceof Error ? e.message : e);
      return [];
    }),
  ]);

  // What can be shared: the plan's stops, then the viewer's own saved places in the trip's cities.
  const stops = trip.plan?.days.flatMap((d) => d.stops.filter((s) => s.kind !== "stay").map((s, i) => ({ place: s.place, label: `Day ${d.day} · stop ${i + 1}` }))) ?? [];
  const inPlan = new Set(stops.map((s) => s.place.providerPlaceId));
  const store = await savedStore();
  const saved = (
    await Promise.all(tripLegs(trip.preferences).map((l) => store.forCity(viewerId, l.city, l.country).catch(() => [])))
  )
    .flat()
    .filter((s) => !inPlan.has(s.place.providerPlaceId))
    .map((s): ShareablePlace => ({ place: s.place, label: `Saved · ${s.city}` }));

  // Only the owner adds a shared place to the plan (an AI edit with the usual cost sheet).
  const editConfirm =
    role === "owner" && trip.status === "ready" && getTripEditor()
      ? confirmCopy("edit_plan", await (await requestStores()).quota.snapshot(trip.ownerId))
      : undefined;

  return (
    <>
      <TripHeader trip={trip} group={<TripGroupSection tripId={trip.id} role={role} viewerId={viewerId} />} />
      <TripTabs tripId={trip.id} active="chat" />
      {members.length > 1 && <NotificationsPrompt />}
      <ChatRoom
        tripId={trip.id}
        viewerId={viewerId}
        country={trip.preferences.country}
        members={members}
        initial={messages}
        shareable={[...saved, ...stops]}
        editConfirm={editConfirm}
        inPlan={[...inPlan]}
        role={role}
        polls={polls}
        days={trip.plan?.days.length ?? 0}
        stops={trip.plan?.days.flatMap((d) => d.stops.filter((s) => s.kind !== "stay").map((s) => ({ id: s.id, name: s.place.name, day: d.day }))) ?? []}
      />
    </>
  );
}
