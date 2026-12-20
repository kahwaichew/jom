import { serve } from "inngest/next";
import { functions, inngest } from "@/lib/jobs/inngest";

/**
 * Inngest calls this route to run Jom's background jobs, one step per request
 * when needed (ADR 0019). Requests are signed with INNGEST_SIGNING_KEY, which
 * the SDK checks, so this route skips the sign-in gate (see src/proxy.ts).
 * A step may run up to 300 s, the most the Vercel Hobby plan allows.
 */
export const maxDuration = 300;

export const { GET, POST, PUT } = serve({ client: inngest, functions });
