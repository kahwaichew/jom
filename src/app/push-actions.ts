"use server";

import { z } from "zod";
import { notify, pushConfig } from "@/lib/notify/push";
import { currentUserId } from "@/lib/session/user";
import { pushStore } from "@/lib/store";

type Result = { ok: true } | { ok: false; error: string };

const Subscription = z.object({
  endpoint: z.url().startsWith("https://").max(1000),
  keys: z.object({ p256dh: z.string().min(1).max(200), auth: z.string().min(1).max(100) }),
});

export async function savePushSubscription(input: unknown): Promise<Result> {
  const userId = await currentUserId();
  if (!userId) return { ok: false, error: "Please sign in again first." };
  const sub = Subscription.safeParse(input);
  if (!sub.success) return { ok: false, error: "This browser gave Jom an unusable subscription." };
  try {
    await (await pushStore()).save(userId, sub.data);
    return { ok: true };
  } catch (e) {
    console.error("[push-save]", e instanceof Error ? e.message : e);
    return { ok: false, error: e instanceof Error && e.message.includes("migration") ? e.message : "Couldn't turn notifications on. Please try again." };
  }
}

export async function removePushSubscription(endpoint: string): Promise<Result> {
  const userId = await currentUserId();
  if (!userId) return { ok: false, error: "Please sign in again first." };
  await (await pushStore()).remove(userId, endpoint).catch((e: unknown) => console.error("[push-remove]", e instanceof Error ? e.message : e));
  return { ok: true };
}

/** "Send a test" on Me: proves this device receives notifications. */
export async function sendTestPush(): Promise<Result> {
  const userId = await currentUserId();
  if (!userId) return { ok: false, error: "Please sign in again first." };
  if (!pushConfig()) return { ok: false, error: "Notifications aren't set up on the server yet." };
  const sent = await notify(await pushStore(), [userId], { title: "Jom notifications are on", body: "You'll hear about new polls and when someone @mentions you.", url: "/me", tag: "test" });
  return sent > 0 ? { ok: true } : { ok: false, error: "Nothing reached your devices. Turn notifications off and on again." };
}
