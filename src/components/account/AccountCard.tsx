import { PictureOrLetter } from "@/components/ui/PictureOrLetter";
import type { Viewer } from "@/lib/session/user";

const PROVIDER_LABEL: Record<string, string> = { google: "Google", email: "Email link", demo: "Demo mode" };
export const signInMethod = (provider: string) => PROVIDER_LABEL[provider] ?? provider;

/** Who is signed in, at the top of Me. */
export function AccountCard({ viewer, name }: { viewer: Viewer; name: string }) {
  return (
    <div className="mt-6 flex items-center gap-4 rounded-[18px] bg-forest p-4 text-white md:p-5">
      <span className="relative grid size-14 shrink-0 place-items-center rounded-full bg-lime text-xl font-extrabold text-forest">
        <PictureOrLetter name={name} url={viewer.avatarUrl} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-lg font-extrabold">{name}</p>
        <p className="truncate text-sm text-white/80">{viewer.email ?? signInMethod(viewer.provider)}</p>
      </div>
    </div>
  );
}
