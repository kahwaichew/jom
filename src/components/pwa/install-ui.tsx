"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { Download, EllipsisVertical, Share, Smartphone, SquarePlus, X } from "lucide-react";
import { SettingsLink } from "@/components/account/settings";
import { JomLogo } from "@/components/brand/JomLogo";
import { installMode, nudgeAllowed, promptInstall, snoozeNudges, subscribeInstall, type InstallMode } from "@/lib/pwa/install";

/** How this device installs Jom ("none" on the server, when installed, or on desktops without the prompt). */
export function useInstallMode(): InstallMode {
  return useSyncExternalStore(subscribeInstall, installMode, () => "none");
}

/** Like useInstallMode, but "none" while nudges are snoozed (dismissed in the last 30 days). */
function useNudgeMode(): InstallMode {
  const mode = useInstallMode();
  const allowed = useSyncExternalStore(subscribeInstall, () => nudgeAllowed(), () => false);
  return allowed ? mode : "none";
}

/** The steps for browsers with no install dialog, with the icons people will look for. */
export function InstallSteps({ mode }: { mode: "ios" | "menu" }) {
  const steps =
    mode === "ios"
      ? [
          { icon: <Share className="size-5" />, text: <>Tap <b>Share</b> in Safari&apos;s toolbar</> },
          { icon: <SquarePlus className="size-5" />, text: <>Scroll down, tap <b>Add to Home Screen</b></> },
          { icon: <span className="text-sm font-extrabold">Add</span>, text: <>Tap <b>Add</b>. Jom is on your home screen</> },
        ]
      : [
          { icon: <EllipsisVertical className="size-5" />, text: <>Open your browser&apos;s <b>menu</b></> },
          { icon: <SquarePlus className="size-5" />, text: <>Tap <b>Install app</b> or <b>Add to Home screen</b></> },
          { icon: <Download className="size-5" />, text: <>Confirm. Jom is on your home screen</> },
        ];
  return (
    <ol className="grid gap-2">
      {steps.map((s, i) => (
        <li key={i} className="flex items-center gap-3 rounded-[14px] bg-mist p-2.5 text-sm ring-1 ring-line">
          <span className="grid size-6 shrink-0 place-items-center rounded-full bg-forest text-xs font-extrabold text-lime">{i + 1}</span>
          <span className="min-w-0 flex-1">{s.text}</span>
          <span className="grid h-9 min-w-9 shrink-0 place-items-center rounded-[10px] bg-card px-1.5 text-forest ring-1 ring-line">{s.icon}</span>
        </li>
      ))}
    </ol>
  );
}

function InstallButton({ className = "" }: { className?: string }) {
  return (
    <button
      type="button"
      onClick={() => void promptInstall()}
      className={`inline-flex h-12 items-center justify-center gap-2 rounded-[14px] bg-forest px-4 font-extrabold text-lime ${className}`}
    >
      <Download className="size-5" /> Install Jom
    </button>
  );
}

/**
 * Bottom sheet on a ready plan: "Take this trip offline". Appears a moment
 * after the plan shows, once per 30 days at most.
 */
export function InstallSheet() {
  const mode = useNudgeMode();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (mode === "none") return;
    const t = setTimeout(() => setOpen(true), 2500);
    return () => clearTimeout(t);
  }, [mode]);
  if (!open || mode === "none") return null;

  const close = () => {
    setOpen(false);
    snoozeNudges();
  };
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/40 md:items-center" role="dialog" aria-modal="true" aria-labelledby="install-title">
      <div className="w-full max-w-md overflow-hidden rounded-t-[28px] bg-card pb-[max(1.25rem,env(safe-area-inset-bottom))] md:rounded-[28px]">
        <div className="relative flex items-center justify-center bg-lime py-6">
          <JomLogo className="w-24 text-white" />
          <button type="button" onClick={close} aria-label="Close" className="absolute right-4 top-4 grid size-9 place-items-center rounded-full bg-card/80 text-forest">
            <X className="size-4" />
          </button>
        </div>
        <div className="p-5 pb-0">
          <h2 id="install-title" className="text-lg font-extrabold">Take this trip offline</h2>
          <p className="mt-1 text-sm text-mute">
            Add Jom to your home screen. It opens like an app, and your plans still work with no signal abroad.
          </p>
          <div className="mt-4">{mode === "prompt" ? <InstallButton className="w-full" /> : <InstallSteps mode={mode} />}</div>
          <button type="button" onClick={close} className="mt-2 h-11 w-full rounded-[14px] text-sm font-bold text-mute">
            Not now
          </button>
        </div>
      </div>
    </div>
  );
}

/** "New: Jom on your phone" on the trip list, for people who already have plans. */
export function InstallBanner() {
  const mode = useNudgeMode();
  const [steps, setSteps] = useState(false);
  if (mode === "none") return null;
  return (
    <section className="mt-6 rounded-[18px] bg-forest p-4 text-white">
      <div className="flex items-start gap-3">
        <span className="grid size-11 shrink-0 place-items-center rounded-[12px] bg-lime">
          <JomLogo className="w-8 text-white" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-extrabold uppercase tracking-wide text-lime">New</p>
          <h2 className="font-extrabold">Jom is on your phone now</h2>
          <p className="mt-0.5 text-sm text-white/80">Add it to your home screen. Plans open full screen and work offline.</p>
        </div>
        <button type="button" onClick={() => snoozeNudges()} aria-label="Dismiss" className="grid size-8 shrink-0 place-items-center rounded-full text-white/70 hover:bg-white/10">
          <X className="size-4" />
        </button>
      </div>
      {mode === "prompt" ? (
        <button type="button" onClick={() => void promptInstall()} className="mt-3 flex h-11 w-full items-center justify-center gap-2 rounded-[12px] bg-lime font-extrabold text-forest">
          <Download className="size-4" /> Install Jom
        </button>
      ) : steps ? (
        <div className="mt-3 text-ink">
          <InstallSteps mode={mode} />
        </div>
      ) : (
        <button type="button" onClick={() => setSteps(true)} className="mt-3 h-11 w-full rounded-[12px] bg-lime font-extrabold text-forest">
          Show me how
        </button>
      )}
    </section>
  );
}

/** Always-there row on Me (ignores the 30-day snooze); hidden once installed. */
export function InstallRow() {
  if (useInstallMode() === "none") return null;
  return <SettingsLink href="/me/install" icon={Smartphone} label="Add to home screen" hint="Full screen, and plans work offline" />;
}

/** Me > Add to home screen: how this device installs Jom. */
export function InstallCard() {
  const mode = useInstallMode();
  if (mode === "none") return <p className="mt-6 text-sm text-mute">Jom is already on this device, or this browser can&apos;t add it. On a phone, open Jom in Safari or Chrome.</p>;
  return (
    <section className="mt-6 rounded-[18px] bg-lime p-4 text-forest">
      <h2 className="font-extrabold">Add Jom to your home screen</h2>
      <p className="mt-0.5 text-sm">Opens full screen, and your plans work offline.</p>
      <div className="mt-3">{mode === "prompt" ? <InstallButton className="w-full" /> : <InstallSteps mode={mode} />}</div>
    </section>
  );
}
