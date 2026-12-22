"use server";

import { redirect } from "next/navigation";
import { signInUrl } from "@/lib/auth/next-path";
import { type ChatMessage, NewMessage } from "@/lib/groups/chat";
import { notifyMentions } from "@/lib/notify/group";
import { reportError } from "@/lib/observability/report";
import { currentUserId } from "@/lib/session/user";
import { chatStore, groupStore } from "@/lib/store";

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

/** The viewer must be in the trip. With Supabase, row-level security checks the same. */
async function member(tripId: string) {
  const userId = await currentUserId();
  if (!userId) redirect(signInUrl(`/trips/${tripId}/chat`));
  const role = await (await groupStore()).roleOf(tripId, userId);
  return role ? userId : null;
}

const failed = (area: string, e: unknown): { ok: false; error: string } => {
  console.error(`[${area}]`, e instanceof Error ? e.message : e);
  reportError(e, { area });
  return { ok: false, error: e instanceof Error && e.message.includes("migration") ? e.message : "That didn't go through. Please try again." };
};

export async function sendMessage(tripId: string, input: unknown): Promise<Result<{ message: ChatMessage }>> {
  const parsed = NewMessage.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Please check your message." };
  const userId = await member(tripId);
  if (!userId) return { ok: false, error: "You're not in this trip any more." };
  let message: ChatMessage;
  try {
    message = await (await chatStore()).send(tripId, userId, parsed.data);
  } catch (e) {
    return failed("chat-send", e);
  }
  if (parsed.data.kind === "text") await notifyMentions(tripId, userId, parsed.data.body).catch(() => undefined);
  return { ok: true, message };
}

export async function deleteMessage(tripId: string, messageId: string): Promise<Result> {
  const userId = await member(tripId);
  if (!userId) return { ok: false, error: "You're not in this trip any more." };
  try {
    await (await chatStore()).remove(messageId, userId);
    return { ok: true };
  } catch (e) {
    return failed("chat-delete", e);
  }
}

/** Older messages, or ones after a time (catching up after the tab was hidden, and demo mode polling). */
export async function loadMessages(tripId: string, opts: { before?: string; after?: string }): Promise<Result<{ messages: ChatMessage[] }>> {
  const userId = await member(tripId);
  if (!userId) return { ok: false, error: "You're not in this trip any more." };
  try {
    const chat = await chatStore();
    const messages = opts.after ? await chat.since(tripId, opts.after) : await chat.list(tripId, { before: opts.before });
    return { ok: true, messages };
  } catch (e) {
    return failed("chat-load", e);
  }
}

export async function markChatRead(tripId: string): Promise<void> {
  const userId = await member(tripId);
  if (!userId) return;
  await (await chatStore()).markRead(tripId, userId).catch((e: unknown) => console.error("[chat-read]", e instanceof Error ? e.message : e));
}
