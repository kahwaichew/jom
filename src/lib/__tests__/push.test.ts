import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const sendNotification = vi.fn();
vi.mock("web-push", () => ({ sendNotification: (...a: unknown[]) => sendNotification(...a) }));

import { mentionedIds, mentionQuery } from "@/lib/notify/mentions";
import { MemoryPushStore, notify } from "@/lib/notify/push";

const members = [
  { userId: "u1", name: "Mei" },
  { userId: "u2", name: "Mei Lin" },
  { userId: "u3", name: "Alex" },
];

describe("mentionedIds", () => {
  it("finds whole names, case-insensitively", () => {
    expect(mentionedIds("hey @alex, dinner?", members)).toEqual(["u3"]);
  });
  it("prefers the longer name and doesn't also notify the shorter one", () => {
    expect(mentionedIds("@Mei Lin can you book?", members)).toEqual(["u2"]);
  });
  it("finds both when both are named", () => {
    expect(mentionedIds("@Mei and @Mei Lin", members).sort()).toEqual(["u1", "u2"]);
  });
  it("needs a word boundary after the name", () => {
    expect(mentionedIds("@Alexander is not here", members)).toEqual([]);
    expect(mentionedIds("email alex@example.com", members)).toEqual([]);
  });
});

describe("mentionQuery", () => {
  it("returns the @word being typed at the end", () => {
    expect(mentionQuery("hi @Me")).toBe("Me");
    expect(mentionQuery("@")).toBe("");
    expect(mentionQuery("hi there")).toBeNull();
    expect(mentionQuery("mail me@x")).toBeNull();
  });
});

describe("notify", () => {
  const sub = (endpoint: string) => ({ endpoint, keys: { p256dh: "p", auth: "a" } });
  beforeEach(() => {
    sendNotification.mockReset();
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY = "pub";
    process.env.VAPID_PRIVATE_KEY = "priv";
  });
  afterEach(() => {
    delete process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
    delete process.env.VAPID_PRIVATE_KEY;
  });
  const payload = { title: "New poll · Tokyo", body: "Mei: Dinner?", url: "/trips/t1/chat", tag: "poll-t1" };

  it("is off without VAPID keys", async () => {
    delete process.env.VAPID_PRIVATE_KEY;
    const store = new MemoryPushStore();
    await store.save("u1", sub("https://push.example/1"));
    expect(await notify(store, ["u1"], payload)).toBe(0);
    expect(sendNotification).not.toHaveBeenCalled();
  });

  it("sends the JSON payload to every device of the people named", async () => {
    sendNotification.mockResolvedValue({ statusCode: 201 });
    const store = new MemoryPushStore();
    await store.save("u1", sub("https://push.example/1"));
    await store.save("u1", sub("https://push.example/2"));
    await store.save("u2", sub("https://push.example/3"));
    expect(await notify(store, ["u1"], payload)).toBe(2);
    expect(JSON.parse(sendNotification.mock.calls[0][1])).toEqual(payload);
    expect(sendNotification.mock.calls[0][2].vapidDetails.publicKey).toBe("pub");
  });

  it("forgets devices the push service says are gone, and never throws", async () => {
    sendNotification.mockImplementation(async (s: { endpoint: string }) => {
      if (s.endpoint.endsWith("/gone")) throw Object.assign(new Error("Gone"), { statusCode: 410 });
      throw Object.assign(new Error("Busy"), { statusCode: 503 });
    });
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const store = new MemoryPushStore();
    await store.save("u1", sub("https://push.example/gone"));
    await store.save("u1", sub("https://push.example/busy"));
    expect(await notify(store, ["u1"], payload)).toBe(0);
    expect((await store.forUsers(["u1"])).map((s) => s.endpoint)).toEqual(["https://push.example/busy"]);
  });

  it("moves a device to whoever subscribed it last", async () => {
    const store = new MemoryPushStore();
    await store.save("u1", sub("https://push.example/1"));
    await store.save("u2", sub("https://push.example/1"));
    expect(await store.forUsers(["u1"])).toEqual([]);
    expect((await store.forUsers(["u2"])).length).toBe(1);
  });
});
