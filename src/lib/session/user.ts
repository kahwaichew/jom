import "server-only";
import { io } from "next/cache";
import { cookies } from "next/headers";

const COOKIE = "jom_uid";

/**
 * Anonymous user id until Supabase Auth lands. Reading works anywhere on the
 * server; creating the cookie only works in a server action or route handler.
 */
export async function currentUserId(): Promise<string | null> {
  const id = (await cookies()).get(COOKIE)?.value ?? null;
  // What follows reads in-memory stores and the clock, so keep it out of any prerender.
  await io();
  return id;
}

export async function ensureUserId(): Promise<string> {
  const store = await cookies();
  const existing = store.get(COOKIE)?.value;
  if (existing) return existing;
  const id = `anon_${crypto.randomUUID()}`;
  store.set(COOKIE, id, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge: 60 * 60 * 24 * 365, path: "/" });
  return id;
}
