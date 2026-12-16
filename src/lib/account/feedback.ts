import "server-only";
import { z } from "zod";
import { isSupabaseEnabled } from "@/lib/supabase/env";
import { createRequestClient } from "@/lib/supabase/server";

export const FEEDBACK_MAX = 2000;

export const FeedbackInput = z.object({
  message: z.string().trim().min(1, "Write a few words first.").max(FEEDBACK_MAX, `Keep it under ${FEEDBACK_MAX} characters.`),
  // Only the path, so no query strings (which may hold tokens) are stored.
  page: z
    .string()
    .max(200)
    .transform((p) => (p.startsWith("/") ? p.split(/[?#]/)[0] : "")),
});

/** Demo mode keeps feedback in memory so the form can be tried without keys. */
const demoFeedback: { userId: string; page: string; message: string; at: string }[] = [];
export const demoFeedbackLog = () => demoFeedback;

/** Stores one message as the signed-in user (RLS: insert only, never read back). */
export async function saveFeedback(userId: string, input: z.infer<typeof FeedbackInput>): Promise<void> {
  if (!isSupabaseEnabled()) {
    demoFeedback.push({ userId, ...input, at: new Date().toISOString() });
    return;
  }
  const db = await createRequestClient();
  const { error } = await db.from("feedback").insert({ user_id: userId, page: input.page, message: input.message });
  if (error) throw new Error(error.message);
}
