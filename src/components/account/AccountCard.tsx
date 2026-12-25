import { signOut } from "@/app/auth-actions";
import { PictureOrLetter } from "@/components/ui/PictureOrLetter";
import type { Viewer } from "@/lib/session/user";
import { SignOutButton } from "./SignOutButton";

const PROVIDER_NOTE: Record<string, string> = {
  google: "Signed in with Google",
  email: "Signed in with an email link",
  demo: "Demo mode: trips stay on this server",
};

export function AccountCard({ viewer }: { viewer: Viewer }) {
  const label = viewer.name ?? viewer.email ?? "Traveller";
  return (
    <section className="mt-6 flex items-center gap-3 rounded-[18px] bg-card p-4 shadow-[0_0_0_1px_var(--color-line)]">
      <span className="relative grid size-12 shrink-0 place-items-center rounded-full bg-forest text-lg font-extrabold text-lime">
        <PictureOrLetter name={label} url={viewer.avatarUrl} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate font-bold">{label}</p>
        <p className="truncate text-xs text-mute">
          {viewer.name && viewer.email ? `${viewer.email} · ` : ""}
          {PROVIDER_NOTE[viewer.provider] ?? `Signed in with ${viewer.provider}`}
        </p>
      </div>
      <SignOutButton action={signOut} />
    </section>
  );
}
