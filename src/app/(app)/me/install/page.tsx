import type { Metadata } from "next";
import { SettingsPage } from "@/components/account/settings";
import { InstallCard } from "@/components/pwa/install-ui";

export const metadata: Metadata = { title: "Add to home screen" };

export default function InstallPage() {
  return (
    <SettingsPage title="Add to home screen">
      <InstallCard />
    </SettingsPage>
  );
}
