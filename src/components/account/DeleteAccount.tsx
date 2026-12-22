"use client";

import { useActionState, useState } from "react";
import { Trash2 } from "lucide-react";
import { deleteAccount, type FormState } from "@/app/account-actions";
import { Spinner } from "@/components/ui/Spinner";
import { clearOfflineCopies } from "@/lib/pwa/client";
import { unsubscribeDevice } from "@/lib/pwa/push-client";

/** Delete my account: asks in place and needs the word DELETE typed (no browser dialogs). */
export function DeleteAccount() {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState<FormState, FormData>(deleteAccount, {});
  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-1.5 text-sm font-bold text-coral-text underline-offset-2 hover:underline"
      >
        <Trash2 className="size-4" /> Delete my account
      </button>
    );
  }
  return (
    <form action={action} onSubmit={() => {
        void clearOfflineCopies();
        void unsubscribeDevice().catch(() => undefined);
      }}
      role="alertdialog" aria-labelledby="delete-account-title" className="rounded-[18px] bg-coral-soft p-4 text-coral-text">
      <h2 id="delete-account-title" className="font-extrabold">
        Delete your account?
      </h2>
      <p className="mt-1 text-sm">
        This removes your trips, saved places and usage for good, and signs you out. It can&apos;t be undone.
      </p>
      <label className="mt-3 block text-xs font-bold" htmlFor="delete-confirm">
        Type DELETE to confirm
      </label>
      <input
        id="delete-confirm"
        name="confirm"
        autoComplete="off"
        autoCapitalize="characters"
        className="mt-1 h-10 w-full rounded-[10px] bg-card px-3 text-sm text-ink ring-1 ring-line focus:outline-none focus:ring-2 focus:ring-coral-text"
      />
      {state.message && (
        <p role="alert" className="mt-2 text-xs font-semibold">
          {state.message}
        </p>
      )}
      <div className="mt-3 flex gap-2">
        <button
          type="button"
          disabled={pending}
          onClick={() => setOpen(false)}
          className="h-10 flex-1 rounded-[10px] bg-card text-sm font-bold text-forest ring-1 ring-line"
        >
          Keep my account
        </button>
        <button
          disabled={pending}
          className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-[10px] bg-coral-text text-sm font-bold text-white"
        >
          {pending ? (
            <>
              <Spinner className="size-4" /> Deleting…
            </>
          ) : (
            "Delete forever"
          )}
        </button>
      </div>
    </form>
  );
}
