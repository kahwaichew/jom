"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { EMAIL_LINK_ENABLED, isOAuthProvider } from "@/lib/auth/methods";
import { safeNext } from "@/lib/auth/next-path";
import { DEMO_COOKIE } from "@/lib/session/user";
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

async function callbackUrl(next: string) {
  return `${await siteOrigin()}/auth/callback?next=${encodeURIComponent(next)}`;
}

function signInPage(next: string, error: string): never {
  redirect(`/sign-in?error=${error}&next=${encodeURIComponent(next)}`);
}

/** "Continue with Google": starts the OAuth (PKCE) flow and sends the browser to the provider. */
export async function signInWithProvider(formData: FormData) {
  const next = safeNext(formData.get("next"));
  const provider = formData.get("provider");
  if (!isSupabaseEnabled() || !isOAuthProvider(provider)) signInPage(next, "unavailable");

  const supabase = await createRequestClient();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider,
    options: { redirectTo: await callbackUrl(next) },
  });
  if (error || !data.url) {
    console.error("[signInWithProvider]", error?.message);
    signInPage(next, "failed");
  }
  redirect(data.url);
}

/** Passwordless email link. Signs in an existing account or creates one. */
export async function sendEmailLink(_prev: EmailLinkState, formData: FormData): Promise<EmailLinkState> {
  if (!isSupabaseEnabled() || !EMAIL_LINK_ENABLED) return { message: "Email sign-in is not available." };
  const parsed = Email.safeParse(String(formData.get("email") ?? "").trim());
  if (!parsed.success) return { message: "Please enter a valid email address." };

  const supabase = await createRequestClient();
  const { error } = await supabase.auth.signInWithOtp({
    email: parsed.data,
    options: { emailRedirectTo: await callbackUrl(safeNext(formData.get("next"))), shouldCreateUser: true },
  });
  if (error) {
    console.error("[sendEmailLink]", error.message);
    return { message: "We could not send the link. Please try again in a minute." };
  }
  return { ok: true, message: `Check ${parsed.data} for a sign-in link from Jom.` };
}

/** Demo mode only (no Supabase configured): a local account so the app can be tried without keys. */
export async function startDemo(formData: FormData) {
  const next = safeNext(formData.get("next"));
  if (isSupabaseEnabled()) signInPage(next, "unavailable");
  const store = await cookies();
  if (!store.get(DEMO_COOKIE)) {
    store.set(DEMO_COOKIE, `demo_${crypto.randomUUID()}`, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      maxAge: 60 * 60 * 24 * 30,
      path: "/",
    });
  }
  redirect(next);
}

export async function signOut() {
  if (isSupabaseEnabled()) {
    const supabase = await createRequestClient();
    await supabase.auth.signOut();
  } else {
    (await cookies()).delete(DEMO_COOKIE);
  }
  redirect("/");
}
