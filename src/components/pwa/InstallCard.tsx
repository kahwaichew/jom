"use client";

import { useEffect, useState } from "react";
import { Download, Share } from "lucide-react";

type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };
type Mode = "hidden" | "prompt" | "ios";

/**
 * "Add Jom to your home screen". Chrome and Edge get a real install button
 * (beforeinstallprompt); iPhone and iPad Safari, which has no such event, get
 * the two taps to do it. Hidden once Jom runs installed.
 */
export function InstallCard() {
  const [mode, setMode] = useState<Mode>("hidden");
  const [event, setEvent] = useState<InstallEvent | null>(null);

  useEffect(() => {
    const standalone =
      window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
    if (standalone) return;
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setEvent(e as InstallEvent);
      setMode("prompt");
    };
    const onInstalled = () => setMode("hidden");
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    // iPadOS reports itself as a Mac, so touch support tells them apart.
    const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.userAgent.includes("Macintosh") && navigator.maxTouchPoints > 1);
    const t = ios ? setTimeout(() => setMode("ios"), 0) : undefined;
    return () => {
      clearTimeout(t);
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  if (mode === "hidden") return null;
  return (
    <section className="mt-6 flex items-center gap-3 rounded-[18px] bg-lime p-4 text-forest">
      <div className="min-w-0 flex-1">
        <h2 className="font-extrabold">Add Jom to your home screen</h2>
        {mode === "ios" ? (
          <p className="mt-0.5 text-sm">
            Tap <Share className="inline size-4 align-[-3px]" aria-label="Share" /> then <b>Add to Home Screen</b>. Your plans open offline too.
          </p>
        ) : (
          <p className="mt-0.5 text-sm">Opens full screen, and your plans open offline too.</p>
        )}
      </div>
      {mode === "prompt" && event && (
        <button
          type="button"
          onClick={async () => {
            await event.prompt();
            const { outcome } = await event.userChoice;
            if (outcome === "accepted") setMode("hidden");
          }}
          className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl bg-forest px-3 text-sm font-bold text-lime"
        >
          <Download className="size-4" /> Install
        </button>
      )}
    </section>
  );
}
