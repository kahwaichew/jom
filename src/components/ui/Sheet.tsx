"use client";

import { useEffect } from "react";
import { X } from "lucide-react";

/** A bottom sheet on phones, a dialog on wider screens. Escape closes it. */
export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/40 md:items-center" role="dialog" aria-modal="true" aria-labelledby="sheet-title">
      <div className="max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-t-[28px] bg-card p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] md:rounded-[28px]">
        <div className="flex items-start justify-between gap-3">
          <h2 id="sheet-title" className="text-lg font-extrabold">
            {title}
          </h2>
          <button type="button" onClick={onClose} aria-label="Close" className="grid size-9 shrink-0 place-items-center rounded-full ring-1 ring-line">
            <X className="size-4" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
