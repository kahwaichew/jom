import "server-only";
import { createServerClient } from "@supabase/ssr";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { supabaseEnv } from "./env";

/**
 * Client for the current request, acting as the signed-in user.
 * Row-level security applies, so it can only see that user's rows.
 */
export async function createRequestClient(): Promise<SupabaseClient> {
  const { url, publishableKey } = supabaseEnv();
  if (!url || !publishableKey) throw new Error("Supabase is not configured");
  const cookieStore = await cookies();
  return createServerClient(url, publishableKey, {
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: (toSet) => {
        try {
          for (const { name, value, options } of toSet) cookieStore.set(name, value, options);
        } catch {
          // Called from a Server Component, which cannot write cookies.
          // The proxy refreshes the session on the next request instead.
        }
      },
    },
  });
}

/**
 * Server-only client with the secret key. It bypasses row-level security, so
 * use it only for work with no user session (background jobs), and always
 * scope queries by id yourself.
 */
export function createSystemClient(): SupabaseClient {
  const { url, secretKey } = supabaseEnv();
  if (!url || !secretKey) throw new Error("SUPABASE_SECRET_KEY is required for background jobs");
  return createClient(url, secretKey, { auth: { persistSession: false, autoRefreshToken: false } });
}
