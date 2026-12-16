"use client";

import { Sparkles, X } from "lucide-react";

/** Chew's rule: anything that spends AI shows its cost and waits for a tap. */
export function ConfirmSheet({
  title,
  detail,
  footnote,
  allowed,
  pending,
  onCancel,
  onConfirm,
  children,
}: {
  title: string;
  detail: string;
  footnote?: string;
  allowed: boolean;
  pending: boolean;
  onCancel: () => void;
  onConfirm: () => void;
  /** Extra content above the buttons, such as what the edit will do. */
  children?: React.ReactNode;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/40 md:items-center" role="dialog" aria-modal="true" aria-labelledby="confirm-title">
      <div className="w-full max-w-md rounded-t-[28px] bg-card p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] md:rounded-[28px]">
        <div className="flex items-start justify-between">
          <h2 id="confirm-title" className="flex items-center gap-2 text-lg font-extrabold">
            <Sparkles className="size-5 text-lime-text" /> {title}
          </h2>
          <button type="button" onClick={onCancel} aria-label="Close" className="grid size-9 place-items-center rounded-full ring-1 ring-line">
            <X className="size-4" />
          </button>
        </div>
        {children}
        <p className="mt-2 text-sm text-mute">{detail}</p>
        {footnote && <p className="mt-1 text-xs text-mute">{footnote}</p>}
        <div className="mt-5 flex gap-2">
          <button type="button" onClick={onCancel} className="h-12 flex-1 rounded-[14px] font-bold text-forest ring-[1.5px] ring-line">
            Not now
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={!allowed || pending}
            className="h-12 flex-1 rounded-[14px] bg-lime font-extrabold text-forest disabled:opacity-50"
          >
            {pending ? "Starting…" : "Confirm"}
          </button>
        </div>
      </div>
    </div>
  );
}
