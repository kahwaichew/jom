import type { Metadata } from "next";
import { ComingSoon } from "@/components/ui/ComingSoon";
import { PageHeader } from "@/components/ui/PageHeader";

export const metadata: Metadata = { title: "Saved" };

export default function SavedPage() {
  return (
    <>
      <PageHeader title="Saved" />
      <ComingSoon
        title="Your saved places live here"
        body="Paste a RedNote or Instagram link, upload screenshots or type a place. Jom reads the post, finds the real places and keeps them here, by city, ready to drop into a trip."
        phase="Next up in phase 1"
      />
    </>
  );
}
