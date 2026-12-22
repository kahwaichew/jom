import type { Role } from "@/lib/groups/types";
import { groupStore } from "@/lib/store";
import { TripGroup } from "./TripGroup";

/** Loads who's in the trip for the faces and group sheet under the trip title. */
export async function TripGroupSection({ tripId, role, viewerId }: { tripId: string; role: Role; viewerId: string }) {
  const groups = await groupStore();
  const log = (e: unknown) => console.error("[trip-group]", e instanceof Error ? e.message : e);
  const [members, invite] = await Promise.all([
    groups.members(tripId).catch((e: unknown) => (log(e), [])),
    role === "owner" ? groups.invite(tripId).catch((e: unknown) => (log(e), null)) : null,
  ]);
  // Before migration 20261222 there are no member rows: show the viewer as owner so Invite explains the setup step.
  const list = members.length ? members : [{ userId: viewerId, name: "You", role, joinedAt: "" }];
  return <TripGroup tripId={tripId} role={role} viewerId={viewerId} members={list} invite={invite} />;
}
