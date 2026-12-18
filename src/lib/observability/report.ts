import * as Sentry from "@sentry/nextjs";

export type ReportContext = {
  /** Which part of Jom failed, e.g. "generate-plan", "edit-plan", "import". Becomes a Sentry tag. */
  area: string;
  /** Ids only (trip, edit, import, city key). Never plan text, captions or emails. */
  ids?: Record<string, string | undefined>;
};

/**
 * Send a caught error to Sentry. Errors Jom catches and turns into a friendly
 * message never reach Next's error hooks, so jobs and fallbacks report here.
 * A no-op when Sentry is off (no DSN), including in tests.
 */
export function reportError(error: unknown, { area, ids }: ReportContext): void {
  try {
    Sentry.withScope((scope) => {
      scope.setTag("area", area);
      for (const [k, v] of Object.entries(ids ?? {})) if (v) scope.setTag(k, v);
      Sentry.captureException(error);
    });
  } catch {
    // Reporting must never break the request that hit the error.
  }
}
