import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { isSupabaseEnabled } from "@/lib/supabase/env";
import { createRequestClient } from "@/lib/supabase/server";

/**
 * Landing page for email links. Handles both the PKCE `code` flow (default
 * Supabase templates) and `token_hash` links (custom templates).
 */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const next = safeNext(searchParams.get("next"));
  const code = searchParams.get("code");
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;
  if (!isSupabaseEnabled()) return NextResponse.redirect(new URL(next, origin));

  const supabase = await createRequestClient();
  const { error } = code
    ? await supabase.auth.exchangeCodeForSession(code)
    : tokenHash && type
      ? await supabase.auth.verifyOtp({ token_hash: tokenHash, type })
      : { error: new Error("missing code") };

  const target = new URL(next, origin);
  if (error) target.searchParams.set("auth", "failed");
  return NextResponse.redirect(target);
}

/** Only allow same-site relative paths, so the link cannot bounce users elsewhere. */
function safeNext(value: string | null): string {
  return value && value.startsWith("/") && !value.startsWith("//") ? value : "/trips";
}
