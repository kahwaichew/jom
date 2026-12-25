import type { ReactNode } from "react";
import Link from "next/link";
import { ChevronRight, type LucideIcon } from "lucide-react";
import { BackButton } from "@/components/ui/BackButton";

/** The small heading above each block on Me. */
export function GroupTitle({ children }: { children: ReactNode }) {
  return <h2 className="px-1 text-xs font-bold text-mute">{children}</h2>;
}

/** A titled card of rows on Me. */
export function SettingsGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title}>
      <GroupTitle>{title}</GroupTitle>
      <div className="mt-2 divide-y divide-line overflow-hidden rounded-[18px] bg-card shadow-[0_0_0_1px_var(--color-line)]">{children}</div>
    </section>
  );
}

const ROW = "flex min-h-14 w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-mist focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-forest";

type RowProps = { icon: LucideIcon; label: string; /** Shown from tablets up; phones keep to one line. */ hint?: string; value?: ReactNode };

function RowBody({ icon: Icon, label, hint, value }: RowProps) {
  return (
    <>
      <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-lime-soft text-forest">
        <Icon className="size-[18px]" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-semibold">{label}</span>
        {hint && <span className="hidden text-xs text-mute md:block">{hint}</span>}
      </span>
      {value && <span className="shrink-0 text-sm text-mute">{value}</span>}
      <ChevronRight className="size-4 shrink-0 text-mute" />
    </>
  );
}

export function SettingsLink({ href, ...row }: RowProps & { href: string }) {
  return (
    <Link href={href} className={ROW}>
      <RowBody {...row} />
    </Link>
  );
}

export function SettingsButton({ onClick, ...row }: RowProps & { onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className={ROW}>
      <RowBody {...row} />
    </button>
  );
}

/** A page opened from Me: back arrow, title, one readable column. */
export function SettingsPage({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="max-w-2xl">
      <header className="flex items-center gap-3">
        <BackButton fallback="/me" />
        <h1 className="text-xl font-extrabold leading-tight tracking-tight md:text-3xl">{title}</h1>
      </header>
      {children}
    </div>
  );
}

/** A plain card on those pages. */
export function SettingsCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-4 rounded-[18px] bg-card p-4 shadow-[0_0_0_1px_var(--color-line)]">
      <h2 className="font-extrabold">{title}</h2>
      {children}
    </section>
  );
}
