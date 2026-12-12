import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/ui/PageHeader";
import { AccountCard } from "@/components/account/AccountCard";
import { emptySnapshot, remaining } from "@/lib/quota/quota";
import { currentViewer } from "@/lib/session/user";
import { requestStores } from "@/lib/store";
import { isSupabaseEnabled } from "@/lib/supabase/env";

export const metadata: Metadata = { title: "Me" };

export default function MePage() {
  return (
    <>
      <PageHeader title="Me" />
      <Suspense fallback={<div className="mt-6 h-40 animate-pulse rounded-[18px] bg-line/60" />}>
        <Usage />
      </Suspense>
    </>
  );
}

async function Usage() {
  const viewer = await currentViewer();
  const s = viewer ? await (await requestStores()).quota.snapshot(viewer.id) : emptySnapshot();
  const meters = [
    { label: "AI plans", used: s.used.plans, limit: s.limits.plans, left: remaining(s, "plans") },
    { label: "AI edits", used: s.used.aiEdits, limit: s.limits.aiEdits, left: remaining(s, "aiEdits") },
  ];
  return (
    <>
    <AccountCard email={viewer?.email ?? null} isGuest={viewer?.isGuest ?? true} signedIn={!!viewer} enabled={isSupabaseEnabled()} />
    <section className="mt-6 rounded-[18px] bg-card p-4 shadow-[0_0_0_1px_var(--color-line)]">
      <div className="flex items-baseline justify-between">
        <h2 className="font-extrabold">This month</h2>
        <span className="text-xs text-mute">Free plan · resets {s.resetsOn}</span>
      </div>
      <div className="mt-3 grid gap-4">
        {meters.map((m) => (
          <div key={m.label}>
            <div className="flex justify-between text-sm font-semibold">
              <span>{m.label}</span>
              <span className="text-mute">
                {m.left} of {m.limit} left
              </span>
            </div>
            <div className="mt-1 h-2.5 overflow-hidden rounded-full bg-mist ring-1 ring-line">
              <div className="h-full rounded-full bg-forest" style={{ width: `${(m.used / m.limit) * 100}%` }} />
            </div>
          </div>
        ))}
      </div>
      <p className="mt-4 text-xs text-mute">Manual edits are always free. Passport stamps, travel badges and settings come next.</p>
    </section>
    </>
  );
}
