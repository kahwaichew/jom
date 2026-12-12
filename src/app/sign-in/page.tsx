import type { Metadata } from "next";
import { Suspense } from "react";
import { JomLogo } from "@/components/brand/JomLogo";
import { SignInPanel } from "@/components/auth/SignInPanel";
import { EMAIL_LINK_ENABLED, OAUTH_PROVIDERS } from "@/lib/auth/methods";
import { safeNext } from "@/lib/auth/next-path";
import { isSupabaseEnabled } from "@/lib/supabase/env";

export const metadata: Metadata = { title: "Sign in" };

export default function SignInPage({ searchParams }: PageProps<"/sign-in">) {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-8 bg-lime px-6 py-12 text-forest">
      <div className="flex flex-col items-center">
        <h1 className="sr-only">Jom</h1>
        <JomLogo className="w-40 text-white" />
        <p className="mt-2 max-w-40 text-center text-xs font-semibold text-white">Plan to go, go as planned.</p>
      </div>
      <div className="w-full max-w-sm">
        <Suspense fallback={<div className="h-72 animate-pulse rounded-[22px] bg-white/50" />}>
          <Panel searchParams={searchParams} />
        </Suspense>
      </div>
    </main>
  );
}

async function Panel({ searchParams }: Pick<PageProps<"/sign-in">, "searchParams">) {
  const params = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? null;
  return (
    <SignInPanel
      next={safeNext(one(params.next))}
      error={one(params.error)}
      providers={OAUTH_PROVIDERS}
      emailLink={EMAIL_LINK_ENABLED}
      demo={!isSupabaseEnabled()}
    />
  );
}
