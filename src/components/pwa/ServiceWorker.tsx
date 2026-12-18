"use client";

import { useEffect } from "react";
import { listenForInstallPrompt } from "@/lib/pwa/install";

/**
 * Registers public/sw.js in production builds. Left off in `next dev` so
 * cached pages never hide code changes while developing.
 *
 * While offline, in-app links load as full pages instead of client-side
 * navigations: the service worker then answers with the copy saved on this
 * device (or the offline page), where a client-side navigation would stall on
 * code or data that was never downloaded.
 */
export function ServiceWorker() {
  useEffect(() => {
    listenForInstallPrompt();
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).catch(() => undefined);
    document.addEventListener("click", hardNavigateWhenOffline, true);
    return () => document.removeEventListener("click", hardNavigateWhenOffline, true);
  }, []);
  return null;
}

function hardNavigateWhenOffline(e: MouseEvent) {
  if (navigator.onLine || !navigator.serviceWorker.controller) return;
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  const a = (e.target as Element | null)?.closest?.("a[href]");
  if (!(a instanceof HTMLAnchorElement) || a.target || a.hasAttribute("download")) return;
  const url = new URL(a.href);
  if (url.origin !== location.origin || (url.pathname === location.pathname && url.hash)) return;
  e.preventDefault();
  e.stopPropagation();
  location.assign(url.href);
}
