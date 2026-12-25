import type { Metadata } from "next";
import { Suspense } from "react";
import { SettingsPage } from "@/components/account/settings";
import { Travels } from "@/components/account/Travels";
import { CardSkeleton } from "@/components/ui/Skeleton";
import { currentUserId } from "@/lib/session/user";

export const metadata: Metadata = { title: "Stamps and badges" };

export default function TravelsPage() {
  return (
    <SettingsPage title="Stamps and badges">
      <Suspense fallback={<CardSkeleton className="mt-6" media={false} />}>
        <MyTravels />
      </Suspense>
    </SettingsPage>
  );
}

async function MyTravels() {
  const userId = await currentUserId();
  return userId && <Travels userId={userId} />;
}
