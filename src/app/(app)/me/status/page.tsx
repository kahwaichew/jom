import type { Metadata } from "next";
import { Suspense } from "react";
import { CircleCheck, CircleX } from "lucide-react";
import { PageHeader } from "@/components/ui/PageHeader";
import { CardSkeleton } from "@/components/ui/Skeleton";
import { type Check, checkClaude, mapChecks } from "@/lib/health";
import { SupabaseQuotaStore } from "@/lib/quota/supabase-quota";
import { currentViewer } from "@/lib/session/user";
import { isSupabaseEnabled } from "@/lib/supabase/env";
import { createSystemClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Status" };

/** For testing: shows whether Claude and the map keys work in this deployment. Signed-in users only. */
export default function StatusPage() {
  return (
    <>
      <PageHeader eyebrow="For testing" title="Status" />
      <Suspense fallback={<CardSkeleton className="mt-6" media={false} />}>
        <Checks />
      </Suspense>
    </>
  );
}

async function Checks() {
  const viewer = await currentViewer();
  if (!viewer) return null;
  const checks = [await checkClaude(), await limitsCheck(viewer.id, viewer.email), ...(await mapChecks())];
  return (
    <ul className="mt-6 grid gap-3">
      {checks.map((c) => (
        <Row key={c.name} check={c} />
      ))}
      <li className="text-xs text-mute">Each visit makes one tiny Claude call (well under US$0.0001).</li>
    </ul>
  );
}

function Row({ check }: { check: Check }) {
  const Icon = check.ok ? CircleCheck : CircleX;
  return (
    <li className="flex gap-3 rounded-2xl bg-card p-4 shadow-[0_0_0_1px_var(--color-line)]">
      <Icon className={`size-6 shrink-0 ${check.ok ? "text-lime-text" : "text-coral-text"}`} />
      <div className="min-w-0">
        <p className="font-bold">{check.name}</p>
        <p className="break-words text-sm text-mute">{check.detail}</p>
      </div>
    </li>
  );
}

/** Which monthly limits apply to you, read the same way the New trip page reads them. */
async function limitsCheck(userId: string, email: string | null | undefined): Promise<Check> {
  const who = `${email ?? "no email"} (user id ${userId})`;
  if (!isSupabaseEnabled()) return { name: "Plan limits", ok: true, detail: "Demo mode: no limits are stored." };
  try {
    const o = await new SupabaseQuotaStore(createSystemClient()).limits(userId);
    return o
      ? { name: "Plan limits", ok: true, detail: `Test account: ${o.plans} plans and ${o.ai_edits} AI edits a month for ${who}.` }
      : { name: "Plan limits", ok: true, detail: `Free tier (3 plans a month). No quota_overrides row for ${who}.` };
  } catch (e) {
    return { name: "Plan limits", ok: false, detail: `Could not read quota_overrides: ${e instanceof Error ? e.message : e}` };
  }
}
