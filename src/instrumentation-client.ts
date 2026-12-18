import * as Sentry from "@sentry/nextjs";
import { baseSentryOptions, sentryDsn } from "@/lib/observability/sentry-options";

// Runs in the browser before Jom becomes interactive. Sentry starts only when NEXT_PUBLIC_SENTRY_DSN is set.
if (sentryDsn()) Sentry.init(baseSentryOptions());

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
