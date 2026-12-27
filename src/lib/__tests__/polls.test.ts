import { describe, expect, it } from "vitest";
import { isOpen, MemoryPollStore, NewPoll, PollError, rowToPoll, tally } from "@/lib/groups/polls";

const setup = () => {
  const posted: string[] = [];
  const polls = new MemoryPollStore((_t, _a, id) => posted.push(id), async () => "owner");
  return { polls, posted };
};
const dinner = NewPoll.parse({ question: "Dinner on Day 2?", options: [{ label: "Ichiran" }, { label: "Sushi Dai" }] });

describe("polls", () => {
  it("posts the poll in the chat and counts one vote per person", async () => {
    const { polls, posted } = setup();
    const id = await polls.create("t1", dinner, "mei");
    expect(posted).toEqual([id]);
    const [a, b] = (await polls.get(id))!.options;
    await polls.vote(id, [a.id], "mei");
    await polls.vote(id, [b.id], "mei");
    await polls.vote(id, [b.id], "owner");
    const t = tally((await polls.get(id))!);
    expect(t.counts.get(a.id)).toBe(0);
    expect(t.winners).toEqual([b.id]);
    expect(t.voters).toBe(2);
    await expect(polls.vote(id, [a.id, b.id], "alex")).rejects.toMatchObject({ code: "one_choice" });
    await polls.vote(id, [], "owner");
    expect(tally((await polls.get(id))!).voters).toBe(1);
  });

  it("reports ties, and no winner without votes", () => {
    const options = [{ id: "a", label: "A", place: null, action: null }, { id: "b", label: "B", place: null, action: null }];
    expect(tally({ options, votes: [] }).winners).toEqual([]);
    expect(tally({ options, votes: [{ userId: "1", optionIds: ["a"] }, { userId: "2", optionIds: ["b"] }] }).winners).toEqual(["a", "b"]);
  });

  it("only the asker or the owner closes; closed polls take no votes", async () => {
    const { polls } = setup();
    const id = await polls.create("t1", dinner, "mei");
    await expect(polls.close(id, "alex")).rejects.toBeInstanceOf(PollError);
    await polls.close(id, "owner");
    const p = (await polls.get(id))!;
    expect(isOpen(p)).toBe(false);
    await expect(polls.vote(id, [p.options[0].id], "mei")).rejects.toMatchObject({ code: "poll_closed" });
  });

  it("validates new polls", () => {
    expect(NewPoll.safeParse({ question: "Q?", options: [{ label: "only" }] }).success).toBe(false);
    expect(NewPoll.safeParse({ question: "Q?", options: [{ label: "Same" }, { label: "same" }] }).success).toBe(false);
    expect(NewPoll.safeParse({ question: "Q?", options: Array.from({ length: 7 }, (_, i) => ({ label: `o${i}` })) }).success).toBe(false);
    expect(NewPoll.parse({ question: " Q? ", options: [{ label: "a" }, { label: "b" }] })).toMatchObject({ question: "Q?", hours: 24, multi: false, stopId: null });
  });

  it("reads database rows in option order and drops bad places", () => {
    const p = rowToPoll({
      id: "p", trip_id: "t", created_by: null, question: "Q", multi: false, closes_at: "2027-01-01T00:00:00Z", closed_at: null, stop_id: "s1",
      poll_options: [
        { id: "b", position: 1, label: "Drop it", place: null, action: "remove" },
        { id: "a", position: 0, label: "Keep it", place: { bad: true }, action: "keep" },
      ],
      poll_votes: [{ user_id: "u", option_ids: ["b"] }],
    });
    expect(p.options.map((o) => [o.id, o.action, o.place])).toEqual([["a", "keep", null], ["b", "remove", null]]);
    expect(p.votes).toEqual([{ userId: "u", optionIds: ["b"] }]);
  });

  it("reads more time and move options, and ignores unknown actions", () => {
    const p = rowToPoll({
      id: "p", trip_id: "t", created_by: null, question: "Q", multi: false, closes_at: "2027-01-01T00:00:00Z", closed_at: null, stop_id: "s1",
      poll_options: [
        { id: "a", position: 0, label: "More time", place: null, action: "more_time" },
        { id: "b", position: 1, label: "Move", place: null, action: "move" },
        { id: "c", position: 2, label: "Odd", place: null, action: "teleport" },
      ],
      poll_votes: [],
    });
    expect(p.options.map((o) => o.action)).toEqual(["more_time", "move", null]);
  });
});
