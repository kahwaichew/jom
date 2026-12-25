import type { Metadata } from "next";
import { Suspense } from "react";
import { Bell, CreditCard, FileText, ScrollText, ShieldCheck, UserCog } from "lucide-react";
import { signOut } from "@/app/auth-actions";
import { AccountCard } from "@/components/account/AccountCard";
import { FeedbackRow } from "@/components/account/FeedbackButton";
import { NotificationsStatus } from "@/components/account/Notifications";
import { SettingsGroup, SettingsLink } from "@/components/account/settings";
import { SignOutButton } from "@/components/account/SignOutButton";
import { Travels } from "@/components/account/Travels";
import { InstallCard } from "@/components/pwa/install-ui";
import { PageHeader } from "@/components/ui/PageHeader";
import { CardSkeleton, Skeleton } from "@/components/ui/Skeleton";
import { currentProfile } from "@/lib/account/profile";
import { currentUserId } from "@/lib/session/user";

export const metadata: Metadata = { title: "Me" };

/** Phones: account, travels, legal, support, in that order. Wide screens: travels on the left, the menu on the right. */
export default function MePage() {
  return (
    <>
      <PageHeader title="Me" />
      <Suspense fallback={<Skeleton className="mt-6 h-[88px]" />}>
        <Profile />
      </Suspense>
      {/* The second row takes the spare height, so a tall left side leaves no gap in the menu. */}
      <div className="mt-6 grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-2 lg:grid-rows-[auto_1fr]">
        <div className="lg:col-start-2">
          <SettingsGroup title="Account">
            <SettingsLink href="/me/account" icon={UserCog} label="Account settings" hint="Your name, email and sign-in" />
            <SettingsLink href="/me/subscription" icon={CreditCard} label="Subscription" hint="Your plan and what's left this month" />
            <SettingsLink href="/me/notifications" icon={Bell} label="Notifications" hint="Polls and mentions in group trips" value={<NotificationsStatus />} />
          </SettingsGroup>
        </div>
        <div className="grid min-w-0 content-start gap-6 lg:col-start-1 lg:row-span-2 lg:row-start-1">
          <InstallCard />
          <Suspense fallback={<CardSkeleton media={false} />}>
            <MyTravels />
          </Suspense>
        </div>
        <div className="grid content-start gap-6 lg:col-start-2">
          <SettingsGroup title="Privacy and legal">
            <SettingsLink href="/me/privacy" icon={ShieldCheck} label="Privacy" hint="Who sees what, and your public plans" />
            <SettingsLink href="/privacy" icon={FileText} label="Privacy policy" hint="What Jom keeps, and why" />
            <SettingsLink href="/terms" icon={ScrollText} label="Terms and conditions" hint="The rules for using Jom" />
          </SettingsGroup>
          <SettingsGroup title="Support">
            <FeedbackRow page="/me" />
          </SettingsGroup>
          <SignOutButton action={signOut} />
        </div>
      </div>
    </>
  );
}

async function Profile() {
  const profile = await currentProfile();
  return profile && <AccountCard {...profile} />;
}

async function MyTravels() {
  const userId = await currentUserId();
  return userId && <Travels userId={userId} />;
}
