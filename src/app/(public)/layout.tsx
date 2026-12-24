import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { JomLogo } from "@/components/brand/JomLogo";
import { LegalLinks } from "@/components/legal/LegalPage";
import { AppNav, AppNavActive } from "@/components/shell/AppNav";
import { currentUserId } from "@/lib/session/user";

/** Pages anyone can open: Jom's own navigation when signed in, a plain top bar when not. */
export default function PublicLayout({ children }: LayoutProps<"/">) {
  return (
    <Suspense fallback={<div className="min-h-dvh" />}>
      <Shell>{children}</Shell>
    </Suspense>
  );
}

async function Shell({ children }: { children: ReactNode }) {
  if (await currentUserId()) {
    return (
      <div className="min-h-dvh md:pl-20 xl:pl-60">
        <Suspense fallback={<AppNav path="" />}>
          <AppNavActive />
        </Suspense>
        <div className="mx-auto w-full max-w-6xl px-4 pb-32 pt-6 md:px-8 md:pb-12">{children}</div>
      </div>
    );
  }
  return (
    <div className="min-h-dvh">
      <header className="bg-lime">
        <div className="mx-auto flex w-full max-w-6xl items-center justify-between px-4 py-3 md:px-8">
          <Link href="/" aria-label="Jom home">
            <JomLogo className="w-20 text-white" />
          </Link>
          <Link href="/" className="inline-flex h-10 items-center rounded-[12px] bg-forest px-4 text-sm font-bold text-lime">
            Plan your own trip
          </Link>
        </div>
      </header>
      <div className="mx-auto w-full max-w-6xl px-4 pb-12 pt-6 md:px-8">
        {children}
        <LegalLinks className="mt-10" />
      </div>
    </div>
  );
}
