/**
 * Install state for "Add Jom to your home screen" (ADR 0016 addendum).
 *
 * - Chrome, Edge and Samsung Internet fire `beforeinstallprompt`; Jom keeps the
 *   event so a button can open the browser's real install dialog (one tap).
 * - iPhone and iPad have no such event, so Jom shows the Share > Add to Home Screen steps.
 * - Other phones get the browser-menu steps. Desktops without the event see nothing.
 * - A dismissed nudge stays away for 30 days; an installed Jom never asks again.
 */

export type InstallEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

/** How this device installs Jom, or "none" when it can't or already has. */
export type InstallMode = "prompt" | "ios" | "menu" | "none";

export const DISMISS_KEY = "jom_install_dismissed_at";
export const INSTALLED_KEY = "jom_installed";
export const SNOOZE_MS = 30 * 24 * 60 * 60 * 1000;

let deferred: InstallEvent | null = null;
let listening = false;
const subscribers = new Set<() => void>();
const notify = () => subscribers.forEach((fn) => fn());

/** Called once from the root layout so the event is caught however early it fires. */
export function listenForInstallPrompt(): void {
  if (listening || typeof window === "undefined") return;
  listening = true;
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault(); // keep it for Jom's own button instead of the browser's mini bar
    deferred = e as InstallEvent;
    notify();
  });
  window.addEventListener("appinstalled", () => {
    deferred = null;
    remember(INSTALLED_KEY, "1");
    notify();
  });
  if (isStandalone()) remember(INSTALLED_KEY, "1");
}

export function subscribeInstall(fn: () => void): () => void {
  subscribers.add(fn);
  return () => subscribers.delete(fn);
}

export function installMode(): InstallMode {
  if (typeof window === "undefined") return "none";
  if (isStandalone() || recall(INSTALLED_KEY) === "1") return "none";
  if (deferred) return "prompt";
  const ua = navigator.userAgent;
  // iPadOS reports itself as a Mac, so touch support tells them apart.
  if (/iPhone|iPad|iPod/.test(ua) || (ua.includes("Macintosh") && navigator.maxTouchPoints > 1)) return "ios";
  if (/Android|Mobi/.test(ua)) return "menu";
  return "none";
}

/** Opens the browser's install dialog. True when the person accepted. */
export async function promptInstall(): Promise<boolean> {
  const e = deferred;
  if (!e) return false;
  deferred = null; // each event can prompt only once
  await e.prompt();
  const { outcome } = await e.userChoice;
  if (outcome === "accepted") remember(INSTALLED_KEY, "1");
  notify();
  return outcome === "accepted";
}

/** Whether a nudge (sheet or banner) may show now: not snoozed in the last 30 days. */
export function nudgeAllowed(now = Date.now()): boolean {
  const at = Number(recall(DISMISS_KEY) ?? 0);
  return !at || now - at > SNOOZE_MS;
}

export function snoozeNudges(now = Date.now()): void {
  remember(DISMISS_KEY, String(now));
  notify();
}

export function isStandalone(): boolean {
  return window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

function recall(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function remember(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // private mode or storage full: the nudge just shows again later
  }
}
