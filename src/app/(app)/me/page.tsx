import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { CardSkeleton } from "@/components/ui/Skeleton";
import { PageHeader } from "@/components/ui/PageHeader";
import { AccountCard } from "@/components/account/AccountCard";
import { Travels } from "@/components/account/Travels";
import { DeleteAccount } from "@/components/account/DeleteAccount";
import { FeedbackButton } from "@/components/account/FeedbackButton";
import { InstallCard } from "@/components/pwa/install-ui";
import { LegalLinks } from "@/components/legal/LegalPage";
import { emptySnapshot, remaining } from "@/lib/quota/quota";
import { currentViewer } from "@/lib/session/user";
import { groupStore, requestStores } from "@/lib/store";
import { NameForm } from "@/components/account/NameForm";
import { NotificationsCard } from "@/components/account/Notifications";

export const metadata: Metadata = { title: "Me" };

export default function MePage() {
  return (
    <>
      <PageHeader title="Me" />
      <InstallCard />
      <Suspense fallback={<CardSkeleton className="mt-6" media={false} />}>
        <Usage />
      </Suspense>
    </>
  );
}

async function Usage() {
  const viewer = await currentViewer();
  const s = viewer ? await (await requestStores()).quota.snapshot(viewer.id) : emptySnapshot();
  const groupName = viewer ? await (await groupStore()).displayName(viewer.id).catch(() => null) : null;
  const meters = [
    { label: "AI plans", used: s.used.plans, limit: s.limits.plans, left: remaining(s, "plans") },
    { label: "AI edits", used: s.used.aiEdits, limit: s.limits.aiEdits, left: remaining(s, "aiEdits") },
  ];
  return (
    <>
    {viewer && <AccountCard viewer={viewer} />}
    {viewer && <NotificationsCard />}
    {viewer && <NameForm name={groupName ?? viewer.name ?? viewer.email?.split("@")[0] ?? "Traveller"} />}
    {viewer && (
      <Suspense fallback={<CardSkeleton className="mt-6" media={false} />}>
        <Travels userId={viewer.id} />
      </Suspense>
    )}
    <section className="mt-6 rounded-[18px] bg-card p-4 shadow-[0_0_0_1px_var(--color-line)]">
      <div className="flex items-baseline justify-between">
        <h2 className="font-extrabold">This month</h2>
        <span className="text-xs text-mute">{s.tier === "tester" ? "Test account" : "Free plan"} · resets {s.resetsOn}</span>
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
      <p className="mt-4 text-xs text-mute">Manual edits are always free. Copying a public plan is free too.</p>
    </section>
    {viewer && (
      <section aria-label="Account" className="mt-8 grid gap-4 border-t border-line pt-6">
        <FeedbackButton page="/me" />
        <DeleteAccount />
        <LegalLinks />
      </section>
    )}
    </>
  );
}
