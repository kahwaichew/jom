import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { PictureOrLetter } from "@/components/ui/PictureOrLetter";
import type { Viewer } from "@/lib/session/user";

const PROVIDER_LABEL: Record<string, string> = { google: "Google", email: "Email link", demo: "Demo mode" };
export const signInMethod = (provider: string) => PROVIDER_LABEL[provider] ?? provider;

/** Who is signed in, at the top of Me. Opens Account settings. */
export function AccountCard({ viewer, name }: { viewer: Viewer; name: string }) {
  return (
    <Link href="/me/account" className="mt-6 flex items-center gap-4 rounded-[18px] bg-forest p-4 text-white md:p-5">
      <span className="relative grid size-14 shrink-0 place-items-center rounded-full bg-lime text-xl font-extrabold text-forest">
        <PictureOrLetter name={name} url={viewer.avatarUrl} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-lg font-extrabold">{name}</span>
        <span className="block truncate text-sm text-white/80">{viewer.email ?? signInMethod(viewer.provider)}</span>
      </span>
      <ChevronRight className="size-5 shrink-0 text-white/80" />
    </Link>
  );
}
