"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { deleteAccountData } from "@/lib/account/delete";
import { FeedbackInput, saveFeedback } from "@/lib/account/feedback";
import { DEMO_COOKIE, currentViewer } from "@/lib/session/user";
import { isSupabaseEnabled } from "@/lib/supabase/env";
import { createRequestClient } from "@/lib/supabase/server";
import { reportError } from "@/lib/observability/report";

export type FormState = { ok?: boolean; message?: string };

/** The phrase typed to confirm, so a stray tap can't delete everything. */
const CONFIRM_WORD = "DELETE";

export async function deleteAccount(_prev: FormState, formData: FormData): Promise<FormState> {
  const viewer = await currentViewer();
  if (!viewer) return { message: "Please sign in again first." };
  if (String(formData.get("confirm") ?? "").trim().toUpperCase() !== CONFIRM_WORD) {
    return { message: `Type ${CONFIRM_WORD} to confirm.` };
  }
  try {
    await deleteAccountData(viewer.id);
  } catch (e) {
    console.error("[deleteAccount]", e instanceof Error ? e.message : e);
    reportError(e, { area: "delete-account" });
    return { message: "We couldn't delete your account just now. Please try again, or send us feedback." };
  }
  if (isSupabaseEnabled()) {
    // The user is gone; clear the session cookies too.
    await (await createRequestClient()).auth.signOut().catch(() => undefined);
  } else {
    (await cookies()).delete(DEMO_COOKIE);
  }
  redirect("/?deleted=1");
}

export async function sendFeedback(_prev: FormState, formData: FormData): Promise<FormState> {
  const viewer = await currentViewer();
  if (!viewer) return { message: "Please sign in again first." };
  const parsed = FeedbackInput.safeParse({ message: String(formData.get("message") ?? ""), page: String(formData.get("page") ?? "") });
  if (!parsed.success) return { message: parsed.error.issues[0]?.message ?? "Please check your message." };
  try {
    await saveFeedback(viewer.id, parsed.data);
  } catch (e) {
    console.error("[sendFeedback]", e instanceof Error ? e.message : e);
    reportError(e, { area: "feedback" });
    return { message: "We couldn't send that just now. Please try again in a minute." };
  }
  return { ok: true, message: "Thanks! We read every message." };
}
