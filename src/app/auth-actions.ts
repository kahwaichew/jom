"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { isSupabaseEnabled } from "@/lib/supabase/env";
import { createRequestClient } from "@/lib/supabase/server";

export type EmailLinkState = { ok?: boolean; message?: string };

const Email = z.email().max(254);

async function siteOrigin() {
  if (process.env.NEXT_PUBLIC_SITE_URL) return process.env.NEXT_PUBLIC_SITE_URL.replace(/\/$/, "");
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const proto = h.get("x-forwarded-proto") ?? "https";
  return `${proto}://${host}`;
}

/**
 * Email sign-in link. A guest who already has trips keeps them: their
 * anonymous account is upgraded by adding the email. Anyone else gets a
 * normal magic link (sign up or sign in).
 */
export async function sendEmailLink(_prev: EmailLinkState, formData: FormData): Promise<EmailLinkState> {
  if (!isSupabaseEnabled()) return { message: "Sign-in turns on once Supabase is connected." };
  const parsed = Email.safeParse(String(formData.get("email") ?? "").trim());
  if (!parsed.success) return { message: "Please enter a valid email address." };

  const supabase = await createRequestClient();
  const redirectTo = `${await siteOrigin()}/auth/callback?next=/me`;
  const { data } = await supabase.auth.getClaims();

  const { error } = data?.claims?.is_anonymous
    ? await supabase.auth.updateUser({ email: parsed.data }, { emailRedirectTo: redirectTo })
    : await supabase.auth.signInWithOtp({ email: parsed.data, options: { emailRedirectTo: redirectTo } });

  if (error) {
    // An email that already has an account cannot be attached to this guest.
    if (/already/i.test(error.message)) {
      return { message: "That email already has a Jom account. Sign out, then sign in with it." };
    }
    return { message: "We could not send the link. Please try again in a minute." };
  }
  return { ok: true, message: `Check ${parsed.data} for a link from Jom.` };
}

export async function signOut() {
  if (isSupabaseEnabled()) {
    const supabase = await createRequestClient();
    await supabase.auth.signOut();
  }
  redirect("/");
}
