import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { safeNext } from "@/lib/auth/next-path";
import { isSupabaseEnabled } from "@/lib/supabase/env";
import { createRequestClient } from "@/lib/supabase/server";

/**
 * Where Google (via Supabase) and email links land. Handles the PKCE `code`
 * flow and `token_hash` links (custom email templates), then sends the user on.
 */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const next = safeNext(searchParams.get("next"));
  const failed = (reason: string) =>
    NextResponse.redirect(new URL(`/sign-in?error=${reason}&next=${encodeURIComponent(next)}`, origin));

  if (!isSupabaseEnabled()) return failed("unavailable");
  // The provider sends ?error=access_denied when someone cancels on the consent screen.
  if (searchParams.get("error")) return failed("cancelled");

  const code = searchParams.get("code");
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;
  const supabase = await createRequestClient();
  const { error } = code
    ? await supabase.auth.exchangeCodeForSession(code)
    : tokenHash && type
      ? await supabase.auth.verifyOtp({ token_hash: tokenHash, type })
      : { error: new Error("missing code") };

  if (error) {
    console.error("[auth/callback]", error.message);
    return failed("failed");
  }
  return NextResponse.redirect(new URL(next, origin));
}
