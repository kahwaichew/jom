"use client";

import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import { Mail } from "lucide-react";
import { sendEmailLink, signInWithProvider, startDemo, type EmailLinkState } from "@/app/auth-actions";
import { PROVIDER_LABELS, type OAuthProvider } from "@/lib/auth/methods";
import { Spinner } from "@/components/ui/Spinner";
import { GoogleMark } from "./GoogleMark";

type Props = { next: string; providers: readonly OAuthProvider[]; emailLink: boolean; demo: boolean; error: string | null };

const ERRORS: Record<string, string> = {
  cancelled: "Sign-in was cancelled. Try again when you're ready.",
  failed: "We couldn't sign you in. Please try again.",
  unavailable: "That sign-in option isn't available right now.",
};

export function SignInPanel({ next, providers, emailLink, demo, error }: Props) {
  const [state, emailAction] = useActionState<EmailLinkState, FormData>(sendEmailLink, {});

  return (
    <div className="w-full rounded-[22px] bg-card p-5 text-ink shadow-[0_12px_40px_-12px_rgb(14_59_46/0.35)]">
      <h2 className="text-lg font-extrabold">Start planning</h2>
      <p className="mt-1 text-sm text-mute">Sign in to save your trips and open them on any device.</p>

      {error && (
        <p role="alert" className="mt-3 rounded-xl bg-coral-soft px-3 py-2 text-sm font-semibold text-coral-text">
          {ERRORS[error] ?? ERRORS.failed}
        </p>
      )}

      {demo ? (
        <form action={startDemo} className="mt-4">
          <input type="hidden" name="next" value={next} />
          <SubmitButton pendingLabel="Opening the demo…" className="bg-forest text-lime">Try the demo</SubmitButton>
          <p className="mt-2 text-xs text-mute">
            Demo mode: Supabase is not connected, so Google and email sign-in are off and trips stay on this server.
          </p>
        </form>
      ) : (
        <>
          <div className="mt-4 grid gap-2">
            {providers.map((p) => (
              <form key={p} action={signInWithProvider}>
                <input type="hidden" name="provider" value={p} />
                <input type="hidden" name="next" value={next} />
                <SubmitButton pendingLabel={`Opening ${PROVIDER_LABELS[p]}…`} className="bg-white text-ink ring-[1.5px] ring-line">
                  {p === "google" && <GoogleMark className="size-5" />}
                  Continue with {PROVIDER_LABELS[p]}
                </SubmitButton>
              </form>
            ))}
          </div>

          {emailLink && (
            <>
              <div className="my-4 flex items-center gap-3 text-xs font-semibold text-mute">
                <span className="h-px flex-1 bg-line" /> or get an email link <span className="h-px flex-1 bg-line" />
              </div>
              <form action={emailAction} className="grid gap-2">
                <input type="hidden" name="next" value={next} />
                <label className="sr-only" htmlFor="email">
                  Email
                </label>
                <div className="flex h-12 items-center gap-2 rounded-xl bg-mist px-3 ring-1 ring-line focus-within:ring-2 focus-within:ring-forest">
                  <Mail className="size-4 text-mute" />
                  <input id="email" name="email" type="email" required autoComplete="email" placeholder="you@example.com" className="w-full bg-transparent outline-none" />
                </div>
                <SubmitButton pendingLabel="Sending…" className="bg-lime text-forest">Email me a link</SubmitButton>
              </form>
              {state.message && (
                <p role="status" className={`mt-2 text-sm ${state.ok ? "text-lime-text" : "text-coral-text"}`}>
                  {state.message}
                </p>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}

function SubmitButton({ children, pendingLabel, className }: { children: React.ReactNode; pendingLabel: string; className: string }) {
  const { pending } = useFormStatus();
  return (
    <button
      disabled={pending}
      aria-busy={pending}
      className={`flex h-12 w-full items-center justify-center gap-2 rounded-[14px] font-bold transition-opacity disabled:opacity-80 ${className}`}
    >
      {pending ? (
        <>
          <Spinner /> {pendingLabel}
        </>
      ) : (
        children
      )}
    </button>
  );
}
