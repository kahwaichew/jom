import type { Metadata } from "next";
import { Suspense } from "react";
import { Bell, CreditCard, FileText, ScrollText, ShieldCheck, Stamp, UserCog } from "lucide-react";
import { signOut } from "@/app/auth-actions";
import { AccountCard } from "@/components/account/AccountCard";
import { FeedbackRow } from "@/components/account/FeedbackButton";
import { NotificationsStatus } from "@/components/account/Notifications";
import { SettingsGroup, SettingsLink } from "@/components/account/settings";
import { SignOutButton } from "@/components/account/SignOutButton";
import { InstallRow } from "@/components/pwa/install-ui";
import { PageHeader } from "@/components/ui/PageHeader";
import { Skeleton } from "@/components/ui/Skeleton";
import { currentProfile } from "@/lib/account/profile";

export const metadata: Metadata = { title: "Me" };

/** A short menu. Everything else lives on the page each row opens. */
export default function MePage() {
  return (
    <>
      <PageHeader title="Me" />
      <Suspense fallback={<Skeleton className="mt-6 h-[88px]" />}>
        <Profile />
      </Suspense>
      <div className="mt-6 grid gap-6 lg:grid-cols-2 lg:items-start">
        <div className="grid gap-6">
          <SettingsGroup title="Account">
            <SettingsLink href="/me/account" icon={UserCog} label="Account settings" hint="Your name, email and sign-in" />
            <SettingsLink href="/me/subscription" icon={CreditCard} label="Subscription" hint="Your plan and what's left this month" />
            <SettingsLink href="/me/notifications" icon={Bell} label="Notifications" hint="Polls and mentions in group trips" value={<NotificationsStatus />} />
          </SettingsGroup>
          <SettingsGroup title="Travel">
            <SettingsLink href="/me/travels" icon={Stamp} label="Stamps and badges" hint="Countries visited and badges earned" />
            <InstallRow />
          </SettingsGroup>
        </div>
        <div className="grid gap-6">
          <SettingsGroup title="Privacy and legal">
            <SettingsLink href="/me/privacy" icon={ShieldCheck} label="Privacy" hint="Who sees what, and your public plans" />
            <SettingsLink href="/privacy" icon={FileText} label="Privacy policy" hint="What Jom keeps, and why" />
            <SettingsLink href="/terms" icon={ScrollText} label="Terms and conditions" hint="The rules for using Jom" />
          </SettingsGroup>
          <SettingsGroup title="Support">
            <FeedbackRow page="/me" />
          </SettingsGroup>
        </div>
      </div>
      <SignOutButton action={signOut} />
    </>
  );
}

async function Profile() {
  const profile = await currentProfile();
  return profile && <AccountCard {...profile} />;
}
