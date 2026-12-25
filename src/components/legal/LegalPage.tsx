import Link from "next/link";
import type { ReactNode } from "react";
import { JomLogo } from "@/components/brand/JomLogo";
import { BackButton } from "@/components/ui/BackButton";

/** Where people reach Jom about privacy or the terms. Set NEXT_PUBLIC_CONTACT_EMAIL once the domain's inbox exists. */
export const CONTACT_EMAIL = process.env.NEXT_PUBLIC_CONTACT_EMAIL ?? "";

export function Contact() {
  return CONTACT_EMAIL ? (
    <a href={`mailto:${CONTACT_EMAIL}`} className="font-bold underline underline-offset-2">
      {CONTACT_EMAIL}
    </a>
  ) : (
    <>Send feedback on the Me page</>
  );
}

/** Public page shell for the privacy policy and terms: readable without signing in. */
export function LegalPage({ title, updated, children }: { title: string; updated: string; children: ReactNode }) {
  return (
    <div className="min-h-dvh bg-mist text-ink">
      <header className="flex items-center gap-4 bg-lime px-6 py-5">
        <BackButton fallback="/" />
        <Link href="/" aria-label="Jom home" className="inline-block">
          <JomLogo className="w-20 text-white" />
        </Link>
      </header>
      <main className="mx-auto max-w-2xl px-6 py-8">
        <h1 className="text-3xl font-extrabold tracking-tight">{title}</h1>
        <p className="mt-1 text-sm text-mute">Last updated {updated}</p>
        <div className="legal mt-6 space-y-4 text-[15px] leading-relaxed [&_h2]:mt-8 [&_h2]:text-lg [&_h2]:font-extrabold [&_li]:ml-5 [&_li]:list-disc [&_ul]:space-y-1.5">
          {children}
        </div>
        <LegalLinks className="mt-12" />
      </main>
    </div>
  );
}

export function LegalLinks({ className = "", onLime = false }: { className?: string; onLime?: boolean }) {
  const cls = onLime ? "text-forest/80 hover:text-forest" : "text-mute hover:text-ink";
  return (
    <nav aria-label="Legal" className={`flex gap-4 text-xs font-semibold ${className}`}>
      <Link href="/privacy" className={cls}>
        Privacy
      </Link>
      <Link href="/terms" className={cls}>
        Terms
      </Link>
    </nav>
  );
}
