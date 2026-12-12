import type { Metadata } from "next";
import { ComingSoon } from "@/components/ui/ComingSoon";
import { PageHeader } from "@/components/ui/PageHeader";

export const metadata: Metadata = { title: "Explore" };

export default function ExplorePage() {
  return (
    <>
      <PageHeader title="Explore" />
      <ComingSoon
        title="Starter plans and public trips"
        body="Jom-made starter plans come first. Public plans from other travellers, with likes and badges, arrive in phase 5."
        phase="Phase 5"
      />
    </>
  );
}
