# 2026-12-28: a trip with booked hotels could not be planned

**Reported by Chew**
- The pasted Yunnan trip was read, then planning ended with "We could not plan this trip".

**Found (Sentry)**
- Claude refused the agent's second turn: the text before its earlier thinking had changed. Inngest sorts object keys when it stores a step, so the booked hotels came back in another order when the job resumed. Reproduced with the Inngest dev server.
- The backup code planner then failed too: it planned one city at a time but kept the whole 8-day outline.

**Done**
- What Claude is sent and what it answers are stored as text, word for word. See the update in [ADR 0021](../adr/0021-planning-agent.md).
- The backup planner gives each city its own days of the outline.

**Learned**
- "Plain JSON survives a step" is not enough when the exact text matters. The test for resuming now sorts keys the way Inngest does.
