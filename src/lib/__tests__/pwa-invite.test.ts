import { describe, expect, it } from "vitest";
import { inviteTokenFrom } from "@/lib/pwa/invite";

describe("invite token from pasted text", () => {
  it("reads a plain link", () => {
    expect(inviteTokenFrom("https://jom.global/join/Ab12_cd-34EF")).toBe("Ab12_cd-34EF");
  });

  it("reads a link inside a message, with a query or trailing slash", () => {
    expect(inviteTokenFrom("Come to Kyoto! https://jom.global/join/abcdef123456?x=1 see you")).toBe("abcdef123456");
    expect(inviteTokenFrom("jom.global/join/abcdef123456/")).toBe("abcdef123456");
    expect(inviteTokenFrom("  /join/abcdef123456  ")).toBe("abcdef123456");
  });

  it("ignores text that isn't an invite", () => {
    expect(inviteTokenFrom("https://jom.global/trips/abc")).toBeNull();
    expect(inviteTokenFrom("join/abc")).toBeNull();
    expect(inviteTokenFrom("")).toBeNull();
  });
});
