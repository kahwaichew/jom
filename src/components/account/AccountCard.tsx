import { signOut } from "@/app/auth-actions";
import type { Viewer } from "@/lib/session/user";

const PROVIDER_NOTE: Record<string, string> = {
  google: "Signed in with Google",
  email: "Signed in with an email link",
  demo: "Demo mode: trips stay on this server",
};

export function AccountCard({ viewer }: { viewer: Viewer }) {
  const label = viewer.name ?? viewer.email ?? "Traveller";
  return (
    <section className="mt-6 flex items-center gap-3 rounded-[18px] bg-card p-4 shadow-[0_0_0_1px_var(--color-line)]">
      {viewer.avatarUrl ? (
        // eslint-disable-next-line @next/next/no-img-element -- provider avatar on another host; tiny and not worth image optimisation
        <img src={viewer.avatarUrl} alt="" referrerPolicy="no-referrer" className="size-12 rounded-full object-cover" />
      ) : (
        <span className="grid size-12 place-items-center rounded-full bg-forest text-lg font-extrabold text-lime">
          {label[0].toUpperCase()}
        </span>
      )}
      <div className="min-w-0 flex-1">
        <p className="truncate font-bold">{label}</p>
        <p className="truncate text-xs text-mute">
          {viewer.name && viewer.email ? `${viewer.email} · ` : ""}
          {PROVIDER_NOTE[viewer.provider] ?? `Signed in with ${viewer.provider}`}
        </p>
      </div>
      <form action={signOut}>
        <button className="h-10 rounded-xl px-3 text-sm font-bold text-forest ring-[1.5px] ring-line">Sign out</button>
      </form>
    </section>
  );
}
