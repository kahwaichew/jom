import type { Metadata } from "next";
import { Suspense } from "react";
import { signInMethod } from "@/components/account/AccountCard";
import { DeleteAccount } from "@/components/account/DeleteAccount";
import { NameForm } from "@/components/account/NameForm";
import { SettingsCard, SettingsPage } from "@/components/account/settings";
import { CardSkeleton } from "@/components/ui/Skeleton";
import { currentProfile } from "@/lib/account/profile";

export const metadata: Metadata = { title: "Account settings" };

export default function AccountPage() {
  return (
    <SettingsPage title="Account settings">
      <Suspense fallback={<CardSkeleton className="mt-6" media={false} />}>
        <Account />
      </Suspense>
    </SettingsPage>
  );
}

async function Account() {
  const profile = await currentProfile();
  if (!profile) return null;
  const { viewer, name } = profile;
  return (
    <>
      <NameForm name={name} />
      <SettingsCard title="Sign-in">
        <dl className="mt-2 divide-y divide-line text-sm">
          {viewer.email && <Detail label="Email" value={viewer.email} />}
          <Detail label="Signed in with" value={signInMethod(viewer.provider)} />
        </dl>
      </SettingsCard>
      <SettingsCard title="Delete account">
        <p className="mb-3 mt-1 text-sm text-mute">Removes your trips, saved places and usage for good.</p>
        <DeleteAccount />
      </SettingsCard>
    </>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-4 py-2.5 last:pb-0">
      <dt className="shrink-0 text-mute">{label}</dt>
      <dd className="min-w-0 truncate font-semibold">{value}</dd>
    </div>
  );
}
