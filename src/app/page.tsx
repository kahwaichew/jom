import { Suspense } from "react";
import { JomLogo } from "@/components/brand/JomLogo";
import { LegalLinks } from "@/components/legal/LegalPage";
import { SignInPanel } from "@/components/auth/SignInPanel";
import { Skeleton } from "@/components/ui/Skeleton";
import { EMAIL_LINK_ENABLED, OAUTH_PROVIDERS } from "@/lib/auth/methods";
import { safeNext } from "@/lib/auth/next-path";
import { isSupabaseEnabled } from "@/lib/supabase/env";
import { OpenInAppHint } from "@/components/pwa/InviteHandoff";

/**
 * Landing page and sign-in in one: the logo, the slogan, and the ways in.
 * Signed-in visitors never see it; the proxy sends them to /trips.
 */
export default function Landing({ searchParams }: PageProps<"/">) {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center bg-lime px-6 pb-[max(2rem,env(safe-area-inset-bottom))] pt-12 text-forest">
      {/* Phones: logo, sign-in, features stacked. Wide screens: logo and features left, sign-in right. */}
      <div className="grid w-full max-w-sm gap-10 sm:gap-12 lg:max-w-5xl lg:grid-cols-[minmax(0,1fr)_24rem] lg:items-center lg:gap-x-16 lg:gap-y-10 lg:[grid-template-areas:'brand_panel''features_panel']">
        <div className="flex flex-col items-center lg:items-start lg:[grid-area:brand]">
          <h1 className="sr-only">Jom</h1>
          <JomLogo className="w-56 text-white sm:w-72" />
          <p className="mt-3 max-w-56 text-center text-sm font-semibold text-white sm:max-w-72 lg:max-w-none lg:text-left lg:text-lg">
            Plan to go, go as planned.
          </p>
        </div>
        <div className="w-full lg:[grid-area:panel]">
          <Suspense fallback={<Skeleton onLime className="h-56 rounded-[22px]" />}>
            <Panel searchParams={searchParams} />
          </Suspense>
        </div>
        <section aria-labelledby="what-jom-does" className="w-full text-forest lg:self-start lg:[grid-area:features]">
          <h2 id="what-jom-does" className="text-center text-xs font-extrabold uppercase tracking-widest text-forest/70 lg:text-left">
            What Jom does
          </h2>
          <ul className="mt-3 grid gap-2 text-sm lg:grid-cols-3 lg:gap-3">
            {FEATURES.map((f) => (
              <li key={f.title} className="rounded-2xl bg-white/45 px-4 py-3 lg:p-4">
                <span className="font-extrabold lg:block lg:text-base">{f.title}</span>{" "}
                <span className="text-forest/80 lg:mt-1 lg:block">{f.body}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>
      <LegalLinks onLime className="mt-8 w-full max-w-sm justify-center lg:max-w-5xl lg:justify-start" />
    </main>
  );
}

/** Plain description of the app for visitors and Google's OAuth brand review. */
const FEATURES = [
  { title: "Plans from real places.", body: "Tell Jom where and how you like to travel; it builds day-by-day plans from places checked on the map." },
  { title: "Saves what you find.", body: "Paste a RedNote or Instagram caption or screenshot and Jom keeps the places for your next trip." },
  { title: "Edits with AI.", body: "Ask Jom to swap, move or add stops, preview the change, then keep it or undo." },
];

async function Panel({ searchParams }: Pick<PageProps<"/">, "searchParams">) {
  const params = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? null;
  const deleted = one(params.deleted) === "1";
  const next = safeNext(one(params.next));
  return (
    <>
    {deleted && (
      <p role="status" className="mb-4 rounded-2xl bg-white/60 px-4 py-3 text-center text-sm font-semibold text-forest">
        Your account and everything in it was deleted. Thanks for trying Jom.
      </p>
    )}
    {next.startsWith("/join/") && (
      <p role="status" className="mb-4 rounded-2xl bg-white/60 px-4 py-3 text-center text-sm font-semibold text-forest">
        You&apos;ve been invited to a trip. Sign in and you&apos;ll go straight to it.
      </p>
    )}
    {next.startsWith("/join/") && (
      <div className="mb-4">
        <OpenInAppHint path={next} tone="lime" />
      </div>
    )}
    <SignInPanel
      next={next}
      error={one(params.error)}
      providers={OAUTH_PROVIDERS}
      emailLink={EMAIL_LINK_ENABLED}
      demo={!isSupabaseEnabled()}
    />
    </>
  );
}
