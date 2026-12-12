"use client";

import { useActionState } from "react";
import { Mail } from "lucide-react";
import { sendEmailLink, signOut, type EmailLinkState } from "@/app/auth-actions";

type Props = { email: string | null; isGuest: boolean; signedIn: boolean; enabled: boolean };

export function AccountCard({ email, isGuest, signedIn, enabled }: Props) {
  const [state, action, pending] = useActionState<EmailLinkState, FormData>(sendEmailLink, {});

  if (signedIn && !isGuest) {
    return (
      <section className="mt-6 flex items-center gap-3 rounded-[18px] bg-card p-4 shadow-[0_0_0_1px_var(--color-line)]">
        <span className="grid size-12 place-items-center rounded-full bg-forest text-lg font-extrabold text-lime">
          {(email ?? "?")[0].toUpperCase()}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate font-bold">{email}</p>
          <p className="text-xs text-mute">Your trips are saved to your account.</p>
        </div>
        <form action={signOut}>
          <button className="h-10 rounded-xl px-3 text-sm font-bold text-forest ring-[1.5px] ring-line">Sign out</button>
        </form>
      </section>
    );
  }

  return (
    <section className="mt-6 rounded-[18px] bg-card p-4 shadow-[0_0_0_1px_var(--color-line)]">
      <h2 className="font-extrabold">{signedIn ? "Save your trips" : "Sign in"}</h2>
      <p className="mt-1 text-sm text-mute">
        {!enabled
          ? "Sign-in turns on once Supabase is connected. Trips stay on this server until then."
          : signedIn
            ? "You're planning as a guest. Add your email to keep your trips and open them on any device."
            : "We'll email you a sign-in link. No password needed."}
      </p>
      {enabled && (
        <form action={action} className="mt-3 flex gap-2">
          <label className="sr-only" htmlFor="email">
            Email
          </label>
          <div className="flex h-12 flex-1 items-center gap-2 rounded-xl bg-mist px-3 ring-1 ring-line focus-within:ring-2 focus-within:ring-forest">
            <Mail className="size-4 text-mute" />
            <input id="email" name="email" type="email" required autoComplete="email" placeholder="you@example.com" className="w-full bg-transparent outline-none" />
          </div>
          <button disabled={pending} className="h-12 rounded-xl bg-lime px-4 font-extrabold text-forest disabled:opacity-60">
            {pending ? "Sending…" : "Send link"}
          </button>
        </form>
      )}
      {state.message && (
        <p role="status" className={`mt-2 text-sm ${state.ok ? "text-lime-text" : "text-coral-text"}`}>
          {state.message}
        </p>
      )}
    </section>
  );
}
