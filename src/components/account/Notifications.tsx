"use client";

import { useEffect, useState, useTransition } from "react";
import { Bell, BellOff, X } from "lucide-react";
import { removePushSubscription, savePushSubscription } from "@/app/push-actions";
import { CardSkeleton } from "@/components/ui/Skeleton";
import { Spinner } from "@/components/ui/Spinner";
import { type PushState, pushState, subscribeDevice, unsubscribeDevice } from "@/lib/pwa/push-client";

const PUBLIC_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? "";
const DISMISS_KEY = "jom-push-prompt-dismissed";

function useNotifications() {
  const [state, setState] = useState<PushState | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  useEffect(() => {
    if (PUBLIC_KEY) void pushState().then(setState);
  }, []);
  const turnOn = () =>
    start(async () => {
      setMessage(null);
      try {
        const sub = await subscribeDevice(PUBLIC_KEY);
        if (!sub) {
          const now = await pushState();
          setState(now);
          // "blocked" explains itself; a dismissed prompt just leaves it off.
          if (now === "off") setMessage({ ok: false, text: "Jom needs your OK to send notifications. Tap Turn on and choose Allow." });
          return;
        }
        const r = await savePushSubscription(sub);
        if (r.ok) setState("on");
        else {
          await unsubscribeDevice();
          setMessage({ ok: false, text: r.error });
        }
      } catch {
        setMessage({ ok: false, text: "This browser couldn't turn notifications on." });
      }
    });
  const turnOff = () =>
    start(async () => {
      setMessage(null);
      const endpoint = await unsubscribeDevice();
      if (endpoint) await removePushSubscription(endpoint);
      setState("off");
    });
  return { state, message, pending, turnOn, turnOff };
}

/** "On" or "Off" beside Notifications on Me; empty while unknown. */
export function NotificationsStatus() {
  const { state } = useNotifications();
  if (!PUBLIC_KEY || state === null) return null;
  return state === "on" ? "On" : "Off";
}

/** Me > Notifications: this device's setting. */
export function NotificationsCard() {
  const { state, message, pending, turnOn, turnOff } = useNotifications();
  if (!PUBLIC_KEY) return <p className="mt-6 text-sm text-mute">Notifications aren&apos;t available right now.</p>;
  if (state === null) return <CardSkeleton className="mt-6" media={false} />;
  return (
    <section className="mt-6 rounded-[18px] bg-card p-4 shadow-[0_0_0_1px_var(--color-line)]">
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-lime-soft text-lime-text">{state === "on" ? <Bell className="size-5" /> : <BellOff className="size-5" />}</span>
        <div className="min-w-0 flex-1">
          <h2 className="font-extrabold">Notifications on this device</h2>
          <p className="text-xs text-mute">New polls in your group trips, and when someone @mentions you in a chat.</p>
        </div>
      </div>
      {state === "install" && <p className="mt-3 rounded-xl bg-mist p-3 text-sm">On iPhone and iPad, add Jom to your Home Screen first (Share, then Add to Home Screen), then turn notifications on from there.</p>}
      {state === "unsupported" && <p className="mt-3 text-sm text-mute">This browser can&apos;t show notifications from Jom.</p>}
      {state === "blocked" && <p className="mt-3 text-sm text-mute">Notifications are blocked for Jom. Allow them in this browser&apos;s site settings, then come back.</p>}
      {(state === "off" || state === "on") && (
        <div className="mt-3 flex flex-wrap gap-2">
          {state === "off" ? (
            <button type="button" disabled={pending} onClick={turnOn} className="inline-flex h-11 items-center gap-2 rounded-[12px] bg-lime px-4 text-sm font-extrabold text-forest disabled:opacity-60">
              {pending && <Spinner className="size-4" />} Turn on
            </button>
          ) : (
            <button type="button" disabled={pending} onClick={turnOff} className="h-11 rounded-[12px] px-4 text-sm font-bold text-forest ring-[1.5px] ring-line">
              Turn off
            </button>
          )}
        </div>
      )}
      {message && (
        <p role="status" className={`mt-2 text-xs font-semibold ${message.ok ? "text-lime-text" : "text-coral-text"}`}>
          {message.text}
        </p>
      )}
    </section>
  );
}

/** A one-line offer above the chat, shown until turned on or dismissed on this device. */
export function NotificationsPrompt() {
  const { state, message, pending, turnOn } = useNotifications();
  // Nothing shows until the device state loads after hydration, so reading storage here can't mismatch.
  const [dismissed, setDismissed] = useState(() => {
    try {
      return localStorage.getItem(DISMISS_KEY) === "1";
    } catch {
      return false;
    }
  });
  if (!PUBLIC_KEY || dismissed || (state !== "off" && !(state === "on" && message))) return null;
  const dismiss = () => {
    setDismissed(true);
    try {
      localStorage.setItem(DISMISS_KEY, "1");
    } catch {}
  };
  return (
    <div className="mt-3 flex items-center gap-2 rounded-2xl bg-lime-soft p-2 pl-3 text-sm text-forest">
      <Bell className="size-4 shrink-0" />
      <p className="min-w-0 flex-1 font-semibold">{message ? message.text : "Get a notification for new polls and @mentions?"}</p>
      {state === "off" && (
        <button type="button" disabled={pending} onClick={turnOn} className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-forest px-3 text-xs font-bold text-lime disabled:opacity-60">
          {pending && <Spinner className="size-3" />} Turn on
        </button>
      )}
      <button type="button" onClick={dismiss} aria-label="Not now" className="grid size-9 place-items-center rounded-full">
        <X className="size-4" />
      </button>
    </div>
  );
}
