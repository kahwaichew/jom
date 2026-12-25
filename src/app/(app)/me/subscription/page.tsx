import type { Metadata } from "next";
import { Suspense } from "react";
import { Check } from "lucide-react";
import { SettingsCard, SettingsPage } from "@/components/account/settings";
import { CardSkeleton } from "@/components/ui/Skeleton";
import { MAX_TRIP_DAYS, type Tier } from "@/lib/quota/quota";
import { MONTHLY_IMPORTS } from "@/lib/saved/types";
import { currentUserId } from "@/lib/session/user";
import { requestStores, savedStore } from "@/lib/store";

export const metadata: Metadata = { title: "Subscription" };

const TIER_NAME: Record<Tier, string> = { free: "Free plan", plus: "Jom Plus", trip_pass: "Trip pass", tester: "Test account" };

export default function SubscriptionPage() {
  return (
    <SettingsPage title="Subscription">
      <Suspense fallback={<CardSkeleton className="mt-6" media={false} />}>
        <Subscription />
      </Suspense>
    </SettingsPage>
  );
}

async function Subscription() {
  const userId = await currentUserId();
  if (!userId) return null;
  const [s, imports] = await Promise.all([
    (await requestStores()).quota.snapshot(userId),
    (await savedStore()).importsThisMonth(userId).catch(() => 0),
  ]);
  const meters = [
    { label: "AI plans", used: s.used.plans, limit: s.limits.plans },
    { label: "AI edits", used: s.used.aiEdits, limit: s.limits.aiEdits },
    { label: "Imports from posts", used: imports, limit: MONTHLY_IMPORTS },
  ];
  const resets = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(s.resetsOn));
  const included = [`Trips up to ${MAX_TRIP_DAYS[s.tier]} days`, "Copying public plans", "Group trips, chat and polls"];
  return (
    <>
      <section className="mt-6 rounded-[18px] bg-forest p-5 text-white">
        <h2 className="text-xl font-extrabold text-lime">{TIER_NAME[s.tier]}</h2>
        {s.tier === "free" && <p className="mt-1 text-sm text-white/80">Jom has no paid plans yet, so there is nothing to pay.</p>}
      </section>
      <SettingsCard title="Left this month">
        <div className="mt-3 grid gap-4">
          {meters.map((m) => {
            const left = Math.max(0, m.limit - m.used);
            return (
              <div key={m.label}>
                <div className="flex justify-between text-sm font-semibold">
                  <span>{m.label}</span>
                  <span className="text-mute">
                    {left} of {m.limit}
                  </span>
                </div>
                <div className="mt-1 h-2.5 overflow-hidden rounded-full bg-mist ring-1 ring-line">
                  <div className="h-full rounded-full bg-forest" style={{ width: `${m.limit ? (left / m.limit) * 100 : 0}%` }} />
                </div>
              </div>
            );
          })}
        </div>
        <p className="mt-4 text-xs text-mute">Resets on {resets}.</p>
      </SettingsCard>
      <SettingsCard title="Also included">
        <ul className="mt-2 grid gap-2 text-sm">
          {included.map((line) => (
            <li key={line} className="flex items-center gap-2">
              <Check className="size-4 shrink-0 text-lime-text" /> {line}
            </li>
          ))}
        </ul>
      </SettingsCard>
    </>
  );
}
