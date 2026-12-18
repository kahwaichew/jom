import type { ErrorEvent, EventHint } from "@sentry/nextjs";

/**
 * Shared Sentry settings for the browser, server and edge (ADR 0017).
 *
 * Sentry is off unless NEXT_PUBLIC_SENTRY_DSN is set. The DSN is not a secret
 * (it only lets a client send events), so one public variable serves all three
 * runtimes. Jom sends errors only: no performance tracing, no session replay.
 */
export function sentryDsn(): string | undefined {
  return process.env.NEXT_PUBLIC_SENTRY_DSN?.trim() || undefined;
}

export function sentryEnvironment(): string {
  return process.env.NEXT_PUBLIC_VERCEL_ENV || process.env.VERCEL_ENV || process.env.NODE_ENV || "development";
}

/** Options every runtime passes to Sentry.init. */
export function baseSentryOptions() {
  const dsn = sentryDsn();
  return {
    dsn,
    enabled: Boolean(dsn),
    environment: sentryEnvironment(),
    // No IP address, cookies or request bodies (privacy policy: error reports carry a trip id, not who you are or your plan text).
    sendDefaultPii: false,
    // Console lines can hold plan text or place names; keep navigation and request crumbs only.
    beforeBreadcrumb: (crumb: { category?: string }) => (crumb.category === "console" ? null : crumb),
    beforeSend: scrubEvent,
  };
}

const KEEP_HEADERS = new Set(["user-agent", "referer", "accept-language"]);

/**
 * Last line of defence before an event leaves Jom: drop anything that could
 * identify the person or carry their plan, keep what helps find the bug.
 */
export function scrubEvent(event: ErrorEvent, _hint?: EventHint): ErrorEvent {
  if (event.user) event.user = event.user.id ? { id: event.user.id } : undefined;
  const req = event.request;
  if (req) {
    delete req.cookies;
    delete req.data;
    if (req.query_string) req.query_string = undefined;
    if (req.url) req.url = stripQuery(req.url);
    if (req.headers) {
      req.headers = Object.fromEntries(Object.entries(req.headers).filter(([k]) => KEEP_HEADERS.has(k.toLowerCase())));
    }
  }
  const nextjs = event.contexts?.nextjs as { request_path?: unknown } | undefined;
  if (nextjs && typeof nextjs.request_path === "string") nextjs.request_path = stripQuery(nextjs.request_path);
  return event;
}

function stripQuery(url: string): string {
  const i = url.search(/[?#]/);
  return i === -1 ? url : url.slice(0, i);
}
