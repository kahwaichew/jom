import { CardSkeleton, LoadingLabel, Skeleton } from "@/components/ui/Skeleton";

/** Shown while any app page loads: a page header and cards in the brand shimmer. */
export default function Loading() {
  return (
    <div>
      <LoadingLabel />
      <Skeleton className="mt-2 h-3.5 w-40 rounded-full" />
      <Skeleton className="mt-3 h-9 w-56 rounded-xl" />
      <div className="mt-6 grid gap-6 xl:grid-cols-[2fr_1fr]">
        <CardSkeleton className="xl:row-span-2" />
        <CardSkeleton media={false} />
        <CardSkeleton media={false} />
      </div>
    </div>
  );
}
