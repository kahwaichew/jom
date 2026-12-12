/**
 * Sign-in methods shown on the landing page. To add Apple or GitHub later: turn the
 * provider on in Supabase (Authentication > Sign In / Providers) and add it here.
 */
export const OAUTH_PROVIDERS = ["google"] as const;
export type OAuthProvider = (typeof OAUTH_PROVIDERS)[number];

/** Passwordless email link, for people without Google (it is blocked in mainland China). */
export const EMAIL_LINK_ENABLED = true;

export const PROVIDER_LABELS: Record<OAuthProvider, string> = { google: "Google" };

export function isOAuthProvider(value: unknown): value is OAuthProvider {
  return typeof value === "string" && (OAUTH_PROVIDERS as readonly string[]).includes(value);
}
