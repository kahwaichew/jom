import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ImportForm } from "@/components/saved/ImportForm";
import { PageHeader } from "@/components/ui/PageHeader";
import { CardSkeleton } from "@/components/ui/Skeleton";
import { MONTHLY_IMPORTS } from "@/lib/saved/types";
import { currentUserId } from "@/lib/session/user";
import { savedStore } from "@/lib/store";

export const metadata: Metadata = { title: "Add places" };

/** The centre Add button: import places from a saved post, screenshots or notes. */
export default function AddPage() {
  return (
    <>
      <PageHeader
        eyebrow="From RedNote, Instagram or your notes"
        title="Add places"
      />
      <Suspense fallback={<CardSkeleton className="mt-5" />}>
        <Importer />
      </Suspense>
      <p className="mt-6 text-center text-sm text-mute">
        Ready to go?{" "}
        <Link
          href="/trips/new"
          className="font-bold text-lime-text underline underline-offset-2"
        >
          Plan a new trip
        </Link>
      </p>
    </>
  );
}

async function Importer() {
  const userId = await currentUserId();
  const used = userId
    ? await (await savedStore()).importsThisMonth(userId).catch(() => 0)
    : 0;
  return (
    <ImportForm
      left={Math.max(0, MONTHLY_IMPORTS - used)}
      limit={MONTHLY_IMPORTS}
    />
  );
}
