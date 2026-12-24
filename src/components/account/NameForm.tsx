"use client";

import { useActionState } from "react";
import { saveDisplayName, type NameState } from "@/app/group-actions";
import { Spinner } from "@/components/ui/Spinner";
import { NAME_MAX } from "@/lib/groups/types";

/** The name friends see in a shared trip. Emails are never shown to trip mates. */
export function NameForm({ name }: { name: string }) {
  const [state, action, pending] = useActionState<NameState, FormData>(saveDisplayName, {});
  return (
    <form action={action} className="mt-4 rounded-[18px] bg-card p-4 shadow-[0_0_0_1px_var(--color-line)]">
      <label htmlFor="display-name" className="font-extrabold">
        Your name on Jom
      </label>
      <p className="text-xs text-mute">Friends in your trips see this, and so does everyone when you comment on a public plan. Nobody sees your email.</p>
      <div className="mt-2 flex gap-2">
        <input
          id="display-name"
          name="name"
          defaultValue={name}
          maxLength={NAME_MAX}
          required
          autoComplete="nickname"
          className="h-11 min-w-0 flex-1 rounded-[12px] bg-mist px-3 text-base ring-[1.5px] ring-line focus:outline-none focus:ring-2 focus:ring-forest"
        />
        <button disabled={pending} className="inline-flex h-11 items-center gap-1.5 rounded-[12px] bg-forest px-4 text-sm font-bold text-lime disabled:opacity-60">
          {pending && <Spinner className="size-4" />} Save
        </button>
      </div>
      {state.message && (
        <p role="status" className={`mt-2 text-xs font-semibold ${state.ok ? "text-lime-text" : "text-coral-text"}`}>
          {state.message}
        </p>
      )}
    </form>
  );
}
