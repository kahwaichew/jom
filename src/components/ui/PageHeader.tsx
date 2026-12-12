import type { ReactNode } from "react";

export function PageHeader({ eyebrow, title, action }: { eyebrow?: string; title: string; action?: ReactNode }) {
  return (
    <header className="flex items-end justify-between gap-3">
      <div>
        {eyebrow && <p className="text-xs font-medium text-mute">{eyebrow}</p>}
        <h1 className="text-[26px] font-extrabold leading-tight tracking-tight md:text-3xl">{title}</h1>
      </div>
      {action}
    </header>
  );
}
