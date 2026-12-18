import * as Sentry from "@sentry/nextjs";
import { baseSentryOptions, sentryDsn } from "@/lib/observability/sentry-options";

/** Server and edge start-up (Next instrumentation hook). Sentry starts only when NEXT_PUBLIC_SENTRY_DSN is set. */
export function register() {
  if (!sentryDsn()) return;
  Sentry.init(baseSentryOptions());
}

/** Errors thrown while rendering pages, server actions and route handlers. */
export const onRequestError = Sentry.captureRequestError;
