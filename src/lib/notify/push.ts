import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { reportError } from "@/lib/observability/report";
import { isSupabaseEnabled, supabaseEnv } from "@/lib/supabase/env";
import { createSystemClient } from "@/lib/supabase/server";

export type PushPayload = { title: string; body: string; url: string; tag: string };
export type DeviceSubscription = { endpoint: string; keys: { p256dh: string; auth: string } };

/** Push is on only when both VAPID keys are set (ADR 0027). */
export function pushConfig() {
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  if (!publicKey || !privateKey) return null;
  const subject = process.env.VAPID_SUBJECT || process.env.NEXT_PUBLIC_SITE_URL || "https://jom.global";
  return { publicKey, privateKey, subject };
}

/** Devices that turned notifications on. Reads for other people need the secret key (server only). */
export interface PushStore {
  save(userId: string, sub: DeviceSubscription): Promise<void>;
  remove(userId: string, endpoint: string): Promise<void>;
  forUsers(userIds: string[]): Promise<(DeviceSubscription & { userId: string })[]>;
  /** A device the push service says is gone (404/410). */
  drop(endpoint: string): Promise<void>;
}

export class MemoryPushStore implements PushStore {
  private subs: (DeviceSubscription & { userId: string })[] = [];
  async save(userId: string, sub: DeviceSubscription) {
    this.subs = [...this.subs.filter((s) => s.endpoint !== sub.endpoint), { ...sub, userId }];
  }
  async remove(userId: string, endpoint: string) {
    this.subs = this.subs.filter((s) => !(s.userId === userId && s.endpoint === endpoint));
  }
  async forUsers(userIds: string[]) {
    return this.subs.filter((s) => userIds.includes(s.userId));
  }
  async drop(endpoint: string) {
    this.subs = this.subs.filter((s) => s.endpoint !== endpoint);
  }
}

type Row = { user_id: string; endpoint: string; p256dh: string; auth: string };

export class SupabasePushStore implements PushStore {
  /** `db` acts as the user (own rows); `system` (secret key) reads trip mates' devices to send. */
  constructor(private readonly db: SupabaseClient, private readonly system?: SupabaseClient) {}

  async save(userId: string, sub: DeviceSubscription) {
    // A device moves to whoever signs in on it: clear any old owner first (server side, by endpoint).
    if (this.system) await this.system.from("push_subscriptions").delete().eq("endpoint", sub.endpoint).neq("user_id", userId);
    const { error } = await this.db
      .from("push_subscriptions")
      .upsert({ user_id: userId, endpoint: sub.endpoint, p256dh: sub.keys.p256dh, auth: sub.keys.auth }, { onConflict: "endpoint", ignoreDuplicates: true });
    if (error) throw new Error(error.code === "PGRST205" ? "Notifications are not set up yet: run migration 20261225000000_push_subscriptions.sql in the Supabase SQL Editor." : `Could not save this device: ${error.message}`);
  }
  async remove(userId: string, endpoint: string) {
    const { error } = await this.db.from("push_subscriptions").delete().eq("user_id", userId).eq("endpoint", endpoint);
    if (error) throw new Error(`Could not remove this device: ${error.message}`);
  }
  async forUsers(userIds: string[]) {
    if (!this.system || userIds.length === 0) return [];
    const { data, error } = await this.system.from("push_subscriptions").select("user_id, endpoint, p256dh, auth").in("user_id", userIds).returns<Row[]>();
    if (error) throw new Error(`Could not load devices: ${error.message}`);
    return (data ?? []).map((r) => ({ userId: r.user_id, endpoint: r.endpoint, keys: { p256dh: r.p256dh, auth: r.auth } }));
  }
  async drop(endpoint: string) {
    await this.system?.from("push_subscriptions").delete().eq("endpoint", endpoint);
  }
}

const g = globalThis as unknown as { __jomPush?: MemoryPushStore };
export function memoryPushStore() {
  g.__jomPush ??= new MemoryPushStore();
  return g.__jomPush;
}

/** Sends one notification to every device of these people. Never throws: notifications are best effort. */
export async function notify(store: PushStore, userIds: string[], payload: PushPayload): Promise<number> {
  const config = pushConfig();
  if (!config || userIds.length === 0) return 0;
  let sent = 0;
  try {
    const subs = await store.forUsers(userIds);
    if (subs.length === 0) return 0;
    const { sendNotification } = await import("web-push");
    const body = JSON.stringify(payload);
    await Promise.all(
      subs.map(async (s) => {
        try {
          await sendNotification({ endpoint: s.endpoint, keys: s.keys }, body, {
            vapidDetails: config,
            TTL: 60 * 60 * 24,
            urgency: "normal",
            // Collapses repeats (several mentions in one chat) into one notification on the device.
            topic: payload.tag.replace(/[^\w-]/g, "").slice(0, 32),
            timeout: 10_000,
          });
          sent++;
        } catch (e) {
          const status = (e as { statusCode?: number }).statusCode;
          if (status === 404 || status === 410) await store.drop(s.endpoint).catch(() => undefined);
          else console.error("[push] send failed", status ?? (e instanceof Error ? e.message : e));
        }
      }),
    );
  } catch (e) {
    console.error("[push]", e instanceof Error ? e.message : e);
    reportError(e, { area: "push" });
  }
  return sent;
}

/** The push store for a request: the user's own client, plus the secret key for sending. */
export async function pushStoreFor(db: () => Promise<SupabaseClient>): Promise<PushStore> {
  if (!isSupabaseEnabled()) return memoryPushStore();
  return new SupabasePushStore(await db(), supabaseEnv().secretKey ? createSystemClient() : undefined);
}
