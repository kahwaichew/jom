"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { commentOnPlan, deletePlanComment } from "@/app/public-actions";
import { Avatar } from "@/components/trip/TripGroup";
import { Spinner } from "@/components/ui/Spinner";
import { COMMENT_MAX, type PlanComment } from "@/lib/public/types";
import { ReportButton } from "./PlanActions";

export function Comments({
  slug,
  comments,
  total,
  viewerId,
  viewerName,
  ownerId,
}: {
  slug: string;
  comments: PlanComment[];
  total: number;
  viewerId: string | null;
  viewerName: string | null;
  ownerId: string;
}) {
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <section aria-labelledby="comments-title" className="mt-8 max-w-2xl">
      <h2 id="comments-title" className="text-lg font-extrabold">
        Comments {total > 0 && <span className="text-mute">{total}</span>}
      </h2>
      {viewerId ? (
        <form
          className="mt-3"
          onSubmit={(e) => {
            e.preventDefault();
            start(async () => {
              const r = await commentOnPlan(slug, text);
              if (r.ok) setText("");
              setError(r.ok ? null : r.error);
            });
          }}
        >
          <textarea
            value={text}
            required
            rows={2}
            maxLength={COMMENT_MAX}
            onChange={(e) => setText(e.target.value)}
            aria-label="Your comment"
            placeholder="Been there? Add a tip or ask a question."
            className="w-full resize-none rounded-[14px] bg-card p-3 text-sm ring-1 ring-line focus:outline-none focus:ring-2 focus:ring-forest"
          />
          <div className="mt-1 flex items-center justify-between gap-3">
            <p className="text-xs text-mute">
              Everyone sees this, from <b>{viewerName ?? "Traveller"}</b>.{" "}
              <Link href="/me/account" className="font-bold text-forest underline underline-offset-2">
                Change name
              </Link>
            </p>
            <button type="submit" disabled={pending || !text.trim()} className="inline-flex h-10 items-center gap-2 rounded-[12px] bg-forest px-4 text-sm font-bold text-lime disabled:opacity-50">
              {pending && <Spinner className="size-4" />} Post
            </button>
          </div>
          {error && (
            <p role="alert" className="text-sm font-semibold text-coral-text">
              {error}
            </p>
          )}
        </form>
      ) : (
        <p className="mt-2 text-sm text-mute">
          <Link href={`/?next=${encodeURIComponent(`/p/${slug}`)}`} className="font-bold text-forest underline underline-offset-2">
            Sign in
          </Link>{" "}
          to comment.
        </p>
      )}
      <ul className="mt-4 grid gap-4">
        {comments.map((c) => (
          <CommentRow key={c.id} slug={slug} comment={c} byOwner={c.userId === ownerId} mine={c.userId === viewerId} canDelete={viewerId !== null && [c.userId, ownerId].includes(viewerId)} />
        ))}
      </ul>
      {total > comments.length && comments.length > 0 && <p className="mt-3 text-xs text-mute">Showing the newest {comments.length}.</p>}
    </section>
  );
}

function CommentRow({ slug, comment: c, byOwner, mine, canDelete }: { slug: string; comment: PlanComment; byOwner: boolean; mine: boolean; canDelete: boolean }) {
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <li className="flex gap-3">
      <Avatar member={{ userId: c.userId, name: c.authorName }} />
      <div className="min-w-0 flex-1">
        <p className="text-sm">
          <b>{c.authorName}</b> {byOwner && <span className="rounded-full bg-lime-soft px-1.5 py-0.5 text-[11px] font-bold text-lime-text">Planner</span>}{" "}
          <time dateTime={c.createdAt} className="text-xs text-mute">
            {new Date(c.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })}
          </time>
        </p>
        <p className="whitespace-pre-line break-words text-sm">{c.body}</p>
        <div className="mt-1 flex gap-3">
          {canDelete && (
            <button
              type="button"
              disabled={pending}
              onClick={() =>
                start(async () => {
                  const r = await deletePlanComment(slug, c.id);
                  setError(r.ok ? null : r.error);
                })
              }
              className="text-xs font-semibold text-coral-text disabled:opacity-50"
            >
              {pending ? "Deleting…" : "Delete"}
            </button>
          )}
          {!mine && <ReportButton slug={slug} commentId={c.id} />}
        </div>
        {error && (
          <p role="alert" className="text-xs font-semibold text-coral-text">
            {error}
          </p>
        )}
      </div>
    </li>
  );
}
