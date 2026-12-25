import type { Metadata } from "next";
import { NotificationsCard } from "@/components/account/Notifications";
import { SettingsPage } from "@/components/account/settings";

export const metadata: Metadata = { title: "Notifications" };

export default function NotificationsPage() {
  return (
    <SettingsPage title="Notifications">
      <NotificationsCard />
    </SettingsPage>
  );
}
