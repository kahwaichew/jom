import "server-only";
import { currentViewer, type Viewer } from "@/lib/session/user";
import { groupStore } from "@/lib/store";

/** The signed-in person and the name they go by on Jom. */
export async function currentProfile(): Promise<{ viewer: Viewer; name: string } | null> {
  const viewer = await currentViewer();
  if (!viewer) return null;
  const chosen = await (await groupStore()).displayName(viewer.id).catch(() => null);
  return { viewer, name: chosen ?? viewer.name ?? viewer.email?.split("@")[0] ?? "Traveller" };
}
