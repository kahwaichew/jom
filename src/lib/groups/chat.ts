import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { Place } from "@/lib/domain/schemas";
import { GROUPS_NOT_SET_UP } from "./types";

export const MESSAGE_MAX = 2000;
export const PAGE_SIZE = 50;

export const ChatMessage = z.object({
  id: z.string(),
  tripId: z.string(),
  /** Null for Jom's system lines and for people who deleted their account. */
  authorId: z.string().nullable(),
  kind: z.enum(["text", "place", "system", "poll"]),
  body: z.string(),
  place: Place.nullable(),
  /** Poll messages: the poll they show. */
  pollId: z.string().nullable(),
  createdAt: z.string(),
  deletedAt: z.string().nullable(),
});
export type ChatMessage = z.infer<typeof ChatMessage>;

export const NewMessage = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("text"), body: z.string().trim().min(1, "Write something first.").max(MESSAGE_MAX) }),
  z.object({ kind: z.literal("place"), place: Place, body: z.string().trim().max(300).default("") }),
]);
export type NewMessage = z.infer<typeof NewMessage>;

/** Group chat per trip (migration 20261223, ADR 0025). Members only; RLS enforces it. */
export interface ChatStore {
  /** Newest page, oldest first. `before` pages further back. */
  list(tripId: string, opts?: { before?: string; limit?: number }): Promise<ChatMessage[]>;
  /** Messages after a time, oldest first (catching up, and demo polling). */
  since(tripId: string, after: string): Promise<ChatMessage[]>;
  send(tripId: string, authorId: string, message: NewMessage): Promise<ChatMessage>;
  remove(messageId: string, authorId: string): Promise<void>;
  markRead(tripId: string, userId: string): Promise<void>;
  /** Unread messages from others, per trip, for the signed-in user. */
  unreadCounts(userId: string): Promise<Map<string, number>>;
}

/** Demo mode (no Supabase): chat in memory. Membership is checked by the server actions. */
export class MemoryChatStore implements ChatStore {
  private messages: ChatMessage[] = [];
  private readAt = new Map<string, string>();

  private ofTrip(tripId: string) {
    return this.messages.filter((m) => m.tripId === tripId);
  }
  async list(tripId: string, { before, limit = PAGE_SIZE }: { before?: string; limit?: number } = {}) {
    const all = this.ofTrip(tripId).filter((m) => !before || m.createdAt < before);
    return structuredClone(all.slice(-limit));
  }
  async since(tripId: string, after: string) {
    return structuredClone(this.ofTrip(tripId).filter((m) => m.createdAt > after || (m.deletedAt ?? "") > after));
  }
  async send(tripId: string, authorId: string, message: NewMessage) {
    const m: ChatMessage = {
      id: crypto.randomUUID(),
      tripId,
      authorId,
      kind: message.kind,
      body: message.body,
      place: message.kind === "place" ? message.place : null,
      pollId: null,
      createdAt: this.now(),
      deletedAt: null,
    };
    this.messages.push(m);
    return structuredClone(m);
  }
  /** Same lines the database trigger posts when people join or leave. */
  system(tripId: string, body: string) {
    this.messages.push({ id: crypto.randomUUID(), tripId, authorId: null, kind: "system", body, place: null, pollId: null, createdAt: this.now(), deletedAt: null });
  }
  /** Same as the database's create_poll(): a poll shows in the chat as a message. */
  poll(tripId: string, authorId: string, pollId: string) {
    this.messages.push({ id: crypto.randomUUID(), tripId, authorId, kind: "poll", body: "", place: null, pollId, createdAt: this.now(), deletedAt: null });
  }
  async remove(messageId: string, authorId: string) {
    const m = this.messages.find((x) => x.id === messageId && x.authorId === authorId && !x.deletedAt);
    if (m) Object.assign(m, { body: "", place: null, deletedAt: this.now() });
  }
  async markRead(tripId: string, userId: string) {
    this.readAt.set(`${tripId}|${userId}`, this.now());
  }
  async unreadCounts(userId: string) {
    const counts = new Map<string, number>();
    for (const m of this.messages) {
      const read = this.readAt.get(`${m.tripId}|${userId}`) ?? "";
      if (m.authorId !== userId && !m.deletedAt && m.createdAt > read) counts.set(m.tripId, (counts.get(m.tripId) ?? 0) + 1);
    }
    return counts;
  }
  /** Strictly increasing timestamps, so "since" never misses a message sent in the same millisecond. */
  private last = 0;
  private now() {
    this.last = Math.max(Date.now(), this.last + 1);
    return new Date(this.last).toISOString();
  }
}

type Row = {
  id: string;
  trip_id: string;
  author_id: string | null;
  kind: ChatMessage["kind"];
  body: string;
  place: unknown;
  poll_id?: string | null;
  created_at: string;
  deleted_at: string | null;
};
/** poll_id arrives with migration 20261224 (polls); before it, chat loads without it. */
const COLUMNS = "id, trip_id, author_id, kind, body, place, poll_id, created_at, deleted_at";
const COLUMNS_BEFORE_POLLS = "id, trip_id, author_id, kind, body, place, created_at, deleted_at";

/** Turns a database row (also a Realtime payload) into a message; a bad place becomes a deleted card. */
export function rowToMessage(r: Row): ChatMessage {
  const place = r.place ? Place.safeParse(r.place) : null;
  return {
    id: r.id,
    tripId: r.trip_id,
    authorId: r.author_id,
    kind: r.kind,
    body: r.body ?? "",
    place: place?.success ? place.data : null,
    pollId: r.poll_id ?? null,
    createdAt: r.created_at,
    deletedAt: r.deleted_at ?? (r.kind === "place" && !place?.success ? r.created_at : null),
  };
}

type DbError = { code?: string; message: string } | null;
const notSetUp = (e: DbError) => Boolean(e && ["42P01", "42883", "PGRST202", "PGRST205"].includes(e.code ?? ""));
const CHAT_NOT_SET_UP = GROUPS_NOT_SET_UP.replace("20261222000000_groups.sql", "20261223000000_group_chat.sql");

export class SupabaseChatStore implements ChatStore {
  private cols = COLUMNS;
  constructor(private readonly db: SupabaseClient) {}

  /** Runs a query; if poll_id is missing (polls migration not run yet), retries without it. */
  private async run<T>(query: (cols: string) => PromiseLike<{ data: T; error: DbError }>) {
    let result = await query(this.cols);
    if (result.error?.code === "42703" && this.cols === COLUMNS) {
      this.cols = COLUMNS_BEFORE_POLLS;
      result = await query(this.cols);
    }
    return result;
  }

  async list(tripId: string, { before, limit = PAGE_SIZE }: { before?: string; limit?: number } = {}) {
    const { data, error } = await this.run((cols) => {
      let q = this.db.from("trip_messages").select(cols).eq("trip_id", tripId);
      if (before) q = q.lt("created_at", before);
      return q.order("created_at", { ascending: false }).limit(limit).returns<Row[]>();
    });
    if (notSetUp(error)) return [];
    if (error) throw new Error(`Could not load the chat: ${error.message}`);
    return (data ?? []).map(rowToMessage).reverse();
  }

  async since(tripId: string, after: string) {
    const { data, error } = await this.run((cols) =>
      this.db
        .from("trip_messages")
        .select(cols)
        .eq("trip_id", tripId)
        .or(`created_at.gt.${after},deleted_at.gt.${after}`)
        .order("created_at")
        .returns<Row[]>(),
    );
    if (notSetUp(error)) return [];
    if (error) throw new Error(`Could not load new messages: ${error.message}`);
    return (data ?? []).map(rowToMessage);
  }

  async send(tripId: string, authorId: string, message: NewMessage) {
    const row = { trip_id: tripId, author_id: authorId, kind: message.kind, body: message.body, place: message.kind === "place" ? message.place : null };
    const { data, error } = await this.run((cols) => this.db.from("trip_messages").insert(row).select(cols).single<Row>());
    if (notSetUp(error)) throw new Error(CHAT_NOT_SET_UP);
    if (error || !data) throw new Error(`Could not send: ${error?.message ?? "no row"}`);
    return rowToMessage(data);
  }

  async remove(messageId: string, authorId: string) {
    const { error } = await this.db
      .from("trip_messages")
      .update({ deleted_at: new Date().toISOString() })
      .eq("id", messageId)
      .eq("author_id", authorId)
      .is("deleted_at", null);
    if (error) throw new Error(`Could not delete the message: ${error.message}`);
  }

  async markRead(tripId: string, userId: string) {
    const { error } = await this.db.from("trip_members").update({ last_read_at: new Date().toISOString() }).eq("trip_id", tripId).eq("user_id", userId);
    if (notSetUp(error)) return;
    if (error) throw new Error(`Could not mark the chat read: ${error.message}`);
  }

  async unreadCounts() {
    const { data, error } = await this.db.rpc("unread_chat_counts");
    if (notSetUp(error)) return new Map<string, number>();
    if (error) throw new Error(`Could not count unread messages: ${error.message}`);
    return new Map((data as { trip_id: string; unread: number }[] | null ?? []).map((r) => [r.trip_id, r.unread]));
  }
}
