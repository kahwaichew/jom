import "server-only";
import { io } from "next/cache";
import { cookies } from "next/headers";
import { isSupabaseEnabled } from "@/lib/supabase/env";
import { createRequestClient } from "@/lib/supabase/server";

const COOKIE = "jom_uid";

export type Viewer = { id: string; email: string | null; isGuest: boolean };

/**
 * Who is looking at the page. With Supabase on, this is the Supabase Auth user
 * (guests are anonymous Supabase users). Without it, an anonymous dev cookie.
 */
export async function currentViewer(): Promise<Viewer | null> {
  if (isSupabaseEnabled()) {
    const supabase = await createRequestClient();
    const { data } = await supabase.auth.getClaims();
    await io();
    const c = data?.claims;
    if (!c?.sub) return null;
    return { id: c.sub, email: (c.email as string | undefined) || null, isGuest: Boolean(c.is_anonymous) };
  }
  const id = (await cookies()).get(COOKIE)?.value ?? null;
  // What follows reads in-memory stores and the clock, so keep it out of any prerender.
  await io();
  return id ? { id, email: null, isGuest: true } : null;
}

export async function currentUserId(): Promise<string | null> {
  return (await currentViewer())?.id ?? null;
}

/**
 * Returns the user id, creating a guest if needed. Only works in a server
 * action or route handler, because it may write cookies.
 */
export async function ensureUserId(): Promise<string> {
  if (isSupabaseEnabled()) {
    const supabase = await createRequestClient();
    const { data } = await supabase.auth.getClaims();
    if (data?.claims?.sub) return data.claims.sub;
    const { data: anon, error } = await supabase.auth.signInAnonymously();
    if (error || !anon.user) throw new Error(`Could not start a guest session: ${error?.message ?? "no user"}`);
    return anon.user.id;
  }
  const store = await cookies();
  const existing = store.get(COOKIE)?.value;
  if (existing) return existing;
  const id = `anon_${crypto.randomUUID()}`;
  store.set(COOKIE, id, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge: 60 * 60 * 24 * 365, path: "/" });
  return id;
}
