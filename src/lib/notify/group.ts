import "server-only";
import { after } from "next/server";
import { groupStore, pushStore, requestStores } from "@/lib/store";
import { mentionedIds } from "./mentions";
import { notify, pushConfig } from "./push";

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

/**
 * Loads who's in the trip now (as the signed-in user), then sends after the
 * response, so posting never waits on push services. Off without VAPID keys.
 */
async function prepare(tripId: string, authorId: string) {
  if (!pushConfig()) return null;
  const [members, trip] = await Promise.all([(await groupStore()).members(tripId), (await requestStores()).trips.get(tripId)]);
  const author = members.find((m) => m.userId === authorId);
  if (!trip || !author) return null;
  return { members, author, title: trip.plan?.title ?? trip.preferences.city, store: await pushStore() };
}

/** "Mei mentioned you": only people named with @ in the message, never the author. */
export async function notifyMentions(tripId: string, authorId: string, text: string) {
  if (!text.includes("@")) return;
  const ctx = await prepare(tripId, authorId).catch(() => null);
  if (!ctx) return;
  const to = mentionedIds(text, ctx.members).filter((id) => id !== authorId);
  if (to.length === 0) return;
  after(() =>
    notify(ctx.store, to, {
      title: `${ctx.author.name} mentioned you · ${ctx.title}`,
      body: clip(text, 140),
      url: `/trips/${tripId}/chat`,
      tag: `chat-${tripId}`,
    }),
  );
}

/** "New poll": everyone in the trip except whoever asked. */
export async function notifyPoll(tripId: string, authorId: string, question: string) {
  const ctx = await prepare(tripId, authorId).catch(() => null);
  if (!ctx) return;
  const to = ctx.members.map((m) => m.userId).filter((id) => id !== authorId);
  if (to.length === 0) return;
  after(() =>
    notify(ctx.store, to, {
      title: `New poll · ${ctx.title}`,
      body: clip(`${ctx.author.name}: ${question}`, 140),
      url: `/trips/${tripId}/chat`,
      tag: `poll-${tripId}`,
    }),
  );
}
