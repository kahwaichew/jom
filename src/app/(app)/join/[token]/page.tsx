import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { CityArt } from "@/components/trip/CityArt";
import { JoinButton } from "@/components/trip/JoinButton";
import { OpenInAppHint } from "@/components/pwa/InviteHandoff";
import { CardSkeleton } from "@/components/ui/Skeleton";
import { dateRange } from "@/lib/format";
import { MAX_MEMBERS } from "@/lib/groups/types";
import { currentUserId } from "@/lib/session/user";
import { groupStore } from "@/lib/store";

export const metadata: Metadata = { title: "Join a trip" };

/** Where invite links land, after sign-in (the proxy sends signed-out visitors to sign in first). */
export default function JoinPage({ params }: PageProps<"/join/[token]">) {
  return (
    <main className="mx-auto max-w-md">
      <Suspense fallback={<CardSkeleton className="mt-10" />}>
        <Join params={params} />
      </Suspense>
    </main>
  );
}

async function Join({ params }: { params: PageProps<"/join/[token]">["params"] }) {
  const { token } = await params;
  const userId = await currentUserId();
  const preview = userId ? await (await groupStore()).preview(token, userId).catch(() => null) : null;

  if (!preview) {
    return (
      <Notice title="This invite link doesn't work" body="It may have been replaced by a newer link. Ask whoever sent it for a new one." />
    );
  }
  const going =
    preview.memberNames.length <= 1
      ? `${preview.ownerName} is going`
      : `${preview.memberNames.slice(0, -1).join(", ")} and ${preview.memberNames.at(-1)} are going`;
  return (
    <section className="mt-10 overflow-hidden rounded-[18px] bg-card shadow-[0_0_0_1px_var(--color-line)]">
      <CityArt city={preview.city} className="h-36 w-full" />
      <div className="p-5">
        <p className="text-xs font-bold text-lime-text">{preview.ownerName} invited you</p>
        <h1 className="mt-1 text-2xl font-extrabold tracking-tight">{preview.title}</h1>
        <p className="text-sm text-mute">{dateRange(preview.startDate, preview.days)}</p>
        <p className="mt-3 text-sm">{going}.</p>
        {preview.status === "ok" && (
          <>
            <JoinButton token={token} />
            <p className="mt-2 text-center text-xs text-mute">
              You&apos;ll see the plan and map. Only {preview.ownerName} can change the plan. Joined trips show in the Jom app on your home screen too.
            </p>
            <div className="mt-4">
              <OpenInAppHint path={`/join/${token}`} />
            </div>
          </>
        )}
        {preview.status === "member" && (
          <Link href={`/trips/${preview.tripId}`} className="mt-5 flex h-12 items-center justify-center rounded-[14px] bg-forest font-extrabold text-lime">
            You&apos;re in. Open the trip
          </Link>
        )}
        {preview.status === "expired" && <p className="mt-5 rounded-xl bg-coral-soft p-3 text-sm font-semibold text-coral-text">This link has expired. Ask {preview.ownerName} for a new one.</p>}
        {preview.status === "full" && <p className="mt-5 rounded-xl bg-coral-soft p-3 text-sm font-semibold text-coral-text">This trip is full ({MAX_MEMBERS} people).</p>}
      </div>
    </section>
  );
}

function Notice({ title, body }: { title: string; body: string }) {
  return (
    <section className="mt-10 rounded-[18px] bg-card p-5 shadow-[0_0_0_1px_var(--color-line)]">
      <h1 className="text-xl font-extrabold">{title}</h1>
      <p className="mt-1 text-sm text-mute">{body}</p>
      <Link href="/trips" className="mt-4 flex h-12 items-center justify-center rounded-[14px] bg-lime font-extrabold text-forest">
        Go to your trips
      </Link>
    </section>
  );
}
