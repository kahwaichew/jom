import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { isPublicPath, signInUrl } from "@/lib/auth/next-path";

const DEMO_COOKIE = "jom_demo_uid";

/**
 * Runs before every page. It refreshes the Supabase session cookie, and sends
 * anyone who is not signed in to the landing page, which is also the sign-in
 * page (Jom has no guest mode, ADR 0010).
 * Postgres row-level security is still the real access check.
 */
export async function proxy(request: NextRequest) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

  // Demo mode (no Supabase): a local demo cookie stands in for an account.
  if (!url || !key) return gate(request, Boolean(request.cookies.get(DEMO_COOKIE)), NextResponse.next({ request }));

  let response = NextResponse.next({ request });
  const supabase = createServerClient(url, key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (toSet, headers) => {
        for (const { name, value } of toSet) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of toSet) response.cookies.set(name, value, options);
        for (const [k, v] of Object.entries(headers ?? {})) response.headers.set(k, v);
      },
    },
  });
  // Do not put code between client creation and getClaims: it refreshes the token.
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  const signedIn = Boolean(claims?.sub) && !claims?.is_anonymous;
  return gate(request, signedIn, response);
}

function gate(request: NextRequest, signedIn: boolean, response: NextResponse) {
  const { pathname, search } = request.nextUrl;
  // Signed-in visitors skip the landing page. Old /sign-in links land on it too.
  if (pathname === "/" && signedIn) return redirectKeepingCookies(request, response, "/trips");
  if (pathname === "/sign-in") return redirectKeepingCookies(request, response, signedIn ? "/trips" : `/${search}`);
  if (signedIn || isPublicPath(pathname)) return response;
  // Server actions and other non-page requests get a plain 401 rather than an HTML redirect.
  if (request.method !== "GET" && request.method !== "HEAD") return new NextResponse(null, { status: 401 });
  return redirectKeepingCookies(request, response, signInUrl(pathname + search));
}

function redirectKeepingCookies(request: NextRequest, from: NextResponse, to: string) {
  const res = NextResponse.redirect(new URL(to, request.url));
  for (const c of from.cookies.getAll()) res.cookies.set(c);
  return res;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|icon|apple-icon|manifest.webmanifest|sw\\.js|maplibre/|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)"],
  matcher: ["/((?!api/inngest|_next/static|_next/image|icon|apple-icon|manifest.webmanifest|sw\\.js|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)"],
};
