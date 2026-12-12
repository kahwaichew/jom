import "server-only";
import { io } from "next/cache";
import { cookies } from "next/headers";
import { isSupabaseEnabled } from "@/lib/supabase/env";
import { createRequestClient } from "@/lib/supabase/server";

/** Demo-mode cookie, used only when Supabase is not configured (local runs, keyless previews). */
export const DEMO_COOKIE = "jom_demo_uid";

export type Viewer = {
  id: string;
  email: string | null;
  name: string | null;
  avatarUrl: string | null;
  /** "google", "email" or "demo". */
  provider: string;
};

type Claims = {
  sub?: string;
  email?: string;
  is_anonymous?: boolean;
  user_metadata?: { full_name?: string; name?: string; avatar_url?: string; picture?: string };
  app_metadata?: { provider?: string };
};

/** Turns Supabase JWT claims into a viewer. Anonymous tokens are not accounts in Jom (ADR 0010). */
export function viewerFromClaims(c: Claims | null | undefined): Viewer | null {
  if (!c?.sub || c.is_anonymous) return null;
  const meta = c.user_metadata ?? {};
  return {
    id: c.sub,
    email: c.email || null,
    name: meta.full_name || meta.name || null,
    avatarUrl: meta.avatar_url || meta.picture || null,
    provider: c.app_metadata?.provider ?? "email",
  };
}

/** Who is signed in, or null. */
export async function currentViewer(): Promise<Viewer | null> {
  if (isSupabaseEnabled()) {
    const supabase = await createRequestClient();
    const { data } = await supabase.auth.getClaims();
    await io();
    return viewerFromClaims(data?.claims as Claims | undefined);
  }
  const id = (await cookies()).get(DEMO_COOKIE)?.value ?? null;
  // What follows reads in-memory stores and the clock, so keep it out of any prerender.
  await io();
  return id ? { id, email: null, name: "Demo traveller", avatarUrl: null, provider: "demo" } : null;
}

export async function currentUserId(): Promise<string | null> {
  return (await currentViewer())?.id ?? null;
}
