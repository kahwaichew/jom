import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Plus } from "lucide-react";
import { SavedList } from "@/components/saved/SavedList";
import { PageHeader } from "@/components/ui/PageHeader";
import { CardSkeleton } from "@/components/ui/Skeleton";
import { currentUserId } from "@/lib/session/user";
import { savedStore } from "@/lib/store";

export const metadata: Metadata = { title: "Saved" };

export default function SavedPage() {
  return (
    <>
      <PageHeader
        title="Saved"
        action={
          <Link
            href="/add"
            className="flex h-10 items-center gap-1.5 rounded-full bg-lime px-4 text-sm font-extrabold text-forest"
          >
            <Plus className="size-4" /> Add
          </Link>
        }
      />
      <Suspense fallback={<CardSkeleton className="mt-6" media={false} />}>
        <Saved />
      </Suspense>
    </>
  );
}

async function Saved() {
  const userId = await currentUserId();
  const items = userId
    ? await (await savedStore()).list(userId).catch(() => [])
    : [];
  if (!items.length) {
    return (
      <section className="mt-6 rounded-[18px] bg-card p-5 shadow-[0_0_0_1px_var(--color-line)]">
        <h2 className="text-xl font-extrabold tracking-tight">
          Nothing saved yet
        </h2>
        <p className="mt-1 text-sm text-mute">
          Found a great spot on RedNote or Instagram? Paste the caption or add
          screenshots, and Jom finds the real places on the map and keeps them
          here. Every new trip to that city includes them.
        </p>
        <Link
          href="/add"
          className="mt-4 flex h-12 items-center justify-center gap-2 rounded-[14px] bg-lime font-extrabold text-forest"
        >
          <Plus className="size-5" /> Add places
        </Link>
      </section>
    );
  }
  return <SavedList items={items} />;
}
