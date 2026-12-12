/**
 * Supabase is optional in dev: without these, Jom falls back to in-memory
 * storage and an anonymous cookie, so the app still runs with no keys.
 * Names follow Supabase's publishable/secret API keys (not the legacy anon/service_role JWTs).
 */
export function supabaseEnv() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const secretKey = process.env.SUPABASE_SECRET_KEY;
  return { url, publishableKey, secretKey, enabled: Boolean(url && publishableKey) };
}

export const isSupabaseEnabled = () => supabaseEnv().enabled;
