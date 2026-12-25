"use client";

import { useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { Check, ClipboardPaste, Copy, UserPlus } from "lucide-react";
import { installMode, isStandalone, subscribeInstall } from "@/lib/pwa/install";
import { inviteTokenFrom } from "@/lib/pwa/invite";

type Where = "server" | "app" | "phone-browser" | "desktop";

/** Whether this page runs in the home-screen app, a phone's browser, or a desktop browser. */
function useWhere(): Where {
  return useSyncExternalStore(
    subscribeInstall,
    () => {
      if (isStandalone()) return "app";
      const ua = navigator.userAgent;
      const phone = /iPhone|iPad|iPod|Android|Mobi/.test(ua) || (ua.includes("Macintosh") && navigator.maxTouchPoints > 1);
      return phone ? "phone-browser" : "desktop";
    },
    () => "server",
  );
}

/**
 * On an invite opened in a phone's browser: "Use Jom from your home screen?
 * Copy the invite and paste it there." iPhone always opens links in Safari,
 * which doesn't share the app's sign-in, so this saves signing in twice.
 */
export function OpenInAppHint({ path, tone = "card" }: { path: string; tone?: "card" | "lime" }) {
  const where = useWhere();
  const [copied, setCopied] = useState(false);
  if (where !== "phone-browser") return null;
  const ios = installMode() === "ios" || /iPhone|iPad|iPod|Macintosh/.test(navigator.userAgent);

  const copy = async () => {
    const url = new URL(path, window.location.origin).href;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      window.prompt("Copy this invite link", url);
    }
  };
  return (
    <section className={`rounded-[18px] p-4 text-forest ${tone === "lime" ? "bg-white/60" : "bg-lime-soft ring-1 ring-line"}`}>
      <h2 className="font-extrabold">Jom on your home screen?</h2>
      <p className="mt-0.5 text-sm">
        {ios ? "iPhone opens links in Safari, not in Jom. " : "This opened in your browser. "}
        Copy the invite, open Jom from your home screen, and tap <b>Join a trip</b> on Your trips. No need to sign in here.
      </p>
      <button
        type="button"
        onClick={() => void copy()}
        className="mt-3 inline-flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-[12px] bg-forest font-extrabold text-lime"
      >
        {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
        {copied ? "Copied. Now open Jom" : "Copy invite"}
      </button>
    </section>
  );
}

/**
 * "Join a trip" on Your trips: reads an invite link from the clipboard (iPhone
 * shows its Paste bubble first), or takes it typed in, and opens it here.
 */
export function JoinWithInvite() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);

  const go = (value: string) => {
    const token = inviteTokenFrom(value);
    if (!token) {
      setError("That doesn't look like a Jom invite link.");
      return false;
    }
    router.push(`/join/${token}`);
    return true;
  };
  const pasteFromClipboard = async () => {
    setOpen(true);
    try {
      const clip = await navigator.clipboard.readText();
      if (clip && inviteTokenFrom(clip)) go(clip);
      else if (clip) setText(clip);
    } catch {
      // No clipboard permission: the box below takes it typed or pasted by hand.
    }
  };

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => void pasteFromClipboard()}
        className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-xl px-3 text-sm font-bold text-forest ring-[1.5px] ring-line"
      >
        <UserPlus className="size-4" /> Join a trip
      </button>
      {open && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (go(text)) setOpen(false);
          }}
          className="absolute right-0 top-12 z-30 w-[min(20rem,calc(100vw-2rem))] rounded-[18px] bg-card p-4 shadow-xl ring-1 ring-line"
        >
          <label htmlFor="invite-link" className="text-sm font-extrabold">
            Paste the invite link a friend sent you
          </label>
          <input
            id="invite-link"
            autoFocus
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setError(null);
            }}
            placeholder="https://jom.global/join/…"
            className="mt-2 h-11 w-full rounded-[12px] bg-mist px-3 text-sm ring-1 ring-line focus:outline-none focus:ring-2 focus:ring-forest"
          />
          {error && (
            <p role="alert" className="mt-2 text-xs font-semibold text-coral-text">
              {error}
            </p>
          )}
          <div className="mt-3 flex gap-2">
            <button type="button" onClick={() => setOpen(false)} className="h-10 flex-1 cursor-pointer rounded-[10px] text-sm font-bold text-mute ring-1 ring-line">
              Cancel
            </button>
            <button type="button" onClick={() => void pasteFromClipboard()} aria-label="Paste" className="grid h-10 w-10 cursor-pointer place-items-center rounded-[10px] ring-1 ring-line">
              <ClipboardPaste className="size-4" />
            </button>
            <button className="h-10 flex-1 cursor-pointer rounded-[10px] bg-forest text-sm font-extrabold text-lime">Open invite</button>
          </div>
        </form>
      )}
    </div>
  );
}
