import { Suspense } from "react";
import { JomLogo } from "@/components/brand/JomLogo";
import { LegalLinks } from "@/components/legal/LegalPage";
import { SignInPanel } from "@/components/auth/SignInPanel";
import { Skeleton } from "@/components/ui/Skeleton";
import { EMAIL_LINK_ENABLED, OAUTH_PROVIDERS } from "@/lib/auth/methods";
import { safeNext } from "@/lib/auth/next-path";
import { isSupabaseEnabled } from "@/lib/supabase/env";

/**
 * Landing page and sign-in in one: the logo, the slogan, and the ways in.
 * Signed-in visitors never see it; the proxy sends them to /trips.
 */
export default function Landing({ searchParams }: PageProps<"/">) {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-10 bg-lime px-6 pb-[max(2rem,env(safe-area-inset-bottom))] pt-12 text-forest sm:gap-12">
      <div className="flex flex-col items-center">
        <h1 className="sr-only">Jom</h1>
        <JomLogo className="w-56 text-white sm:w-72" />
        <p className="mt-3 max-w-56 text-center text-sm font-semibold text-white sm:max-w-72">Plan to go, go as planned.</p>
      </div>
      <div className="w-full max-w-sm">
        <Suspense fallback={<Skeleton onLime className="h-56 rounded-[22px]" />}>
          <Panel searchParams={searchParams} />
        </Suspense>
      </div>
      <section aria-labelledby="what-jom-does" className="w-full max-w-sm text-forest">
        <h2 id="what-jom-does" className="text-center text-xs font-extrabold uppercase tracking-widest text-forest/70">
          What Jom does
        </h2>
        <ul className="mt-3 space-y-2 text-sm">
          {FEATURES.map((f) => (
            <li key={f.title} className="rounded-2xl bg-white/45 px-4 py-3">
              <span className="font-extrabold">{f.title}</span> <span className="text-forest/80">{f.body}</span>
            </li>
          ))}
        </ul>
        <LegalLinks onLime className="mt-6 justify-center" />
      </section>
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
  return (
    <>
    {deleted && (
      <p role="status" className="mb-4 rounded-2xl bg-white/60 px-4 py-3 text-center text-sm font-semibold text-forest">
        Your account and everything in it was deleted. Thanks for trying Jom.
      </p>
    )}
    <SignInPanel
      next={safeNext(one(params.next))}
      error={one(params.error)}
      providers={OAUTH_PROVIDERS}
      emailLink={EMAIL_LINK_ENABLED}
      demo={!isSupabaseEnabled()}
    />
    </>
  );
}
