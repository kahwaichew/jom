"use client";

import { useActionState, useState } from "react";
import { MessageSquareHeart, X } from "lucide-react";
import { sendFeedback, type FormState } from "@/app/account-actions";
import { SettingsButton } from "@/components/account/settings";
import { Spinner } from "@/components/ui/Spinner";

const MAX = 2000;

function useFeedbackSheet(page: string) {
  const [open, setOpen] = useState(false);
  // Remount the form each time it opens, so a sent message doesn't linger.
  const [round, setRound] = useState(0);
  const show = () => {
    setRound((r) => r + 1);
    setOpen(true);
  };
  return { show, sheet: open && <FeedbackSheet key={round} page={page} onClose={() => setOpen(false)} /> };
}

/** "Send feedback": a small sheet with one text box. Free, stored in the feedback table. */
export function FeedbackButton({ page, className = "" }: { page: string; className?: string }) {
  const { show, sheet } = useFeedbackSheet(page);
  return (
    <>
      <button
        type="button"
        onClick={show}
        className={`inline-flex items-center gap-1.5 text-sm font-bold text-forest underline-offset-2 hover:underline ${className}`}
      >
        <MessageSquareHeart className="size-4" /> Send feedback
      </button>
      {sheet}
    </>
  );
}

/** The same, as a row on Me. */
export function FeedbackRow({ page }: { page: string }) {
  const { show, sheet } = useFeedbackSheet(page);
  return (
    <>
      <SettingsButton icon={MessageSquareHeart} label="Send feedback" hint="A bug, a wrong place or an idea" onClick={show} />
      {sheet}
    </>
  );
}

function FeedbackSheet({ page, onClose }: { page: string; onClose: () => void }) {
  const [state, action, pending] = useActionState<FormState, FormData>(sendFeedback, {});
  const [text, setText] = useState("");
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/40 md:items-center" role="dialog" aria-modal="true" aria-labelledby="feedback-title">
      <div className="w-full max-w-md rounded-t-[28px] bg-card p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] md:rounded-[28px]">
        <div className="flex items-start justify-between">
          <h2 id="feedback-title" className="text-lg font-extrabold">
            Tell us what you think
          </h2>
          <button type="button" aria-label="Close" onClick={onClose} className="grid size-9 place-items-center rounded-full text-mute hover:text-ink">
            <X className="size-5" />
          </button>
        </div>
        {state.ok ? (
          <>
            <p className="mt-2 text-sm text-mute">{state.message}</p>
            <button type="button" onClick={onClose} className="mt-4 h-11 w-full rounded-[14px] bg-forest text-sm font-bold text-lime">
              Done
            </button>
          </>
        ) : (
          <form action={action}>
            <p className="mt-1 text-sm text-mute">A bug, a wrong place, an idea: anything helps. It&apos;s free.</p>
            <input type="hidden" name="page" value={page} />
            <textarea
              name="message"
              required
              maxLength={MAX}
              rows={5}
              value={text}
              onChange={(e) => setText(e.target.value)}
              aria-label="Your feedback"
              placeholder="What happened, or what would make Jom better?"
              className="mt-3 w-full resize-none rounded-[14px] bg-mist p-3 text-sm ring-1 ring-line focus:outline-none focus:ring-2 focus:ring-forest"
            />
            <div className="mt-1 flex justify-between text-xs text-mute">
              <span role="alert" className="font-semibold text-coral-text">
                {state.message}
              </span>
              <span>
                {text.length}/{MAX}
              </span>
            </div>
            <button
              disabled={pending || !text.trim()}
              className="mt-3 inline-flex h-11 w-full items-center justify-center gap-2 rounded-[14px] bg-forest text-sm font-bold text-lime disabled:opacity-50"
            >
              {pending ? (
                <>
                  <Spinner className="size-4" /> Sending…
                </>
              ) : (
                "Send"
              )}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
