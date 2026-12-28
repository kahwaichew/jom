# 0038. A plan says where dinner is, and what to do inside a long visit

Date: 2026-12-28 · Status: Accepted (builds on 0013 and 0021)

## Context
Two testers on the same 10-day Tokyo trip reported gaps: two dinners were missing, and "some spots that take full day or long hours need to be details". Reading the code showed several ways to lose a dinner. We don't know which ones hit that trip.

- The planning skill told Claude to plan no city meals on a full-day attraction, and mentioned only lunch for relaxed days.
- A restaurant Claude named that the map could not find was dropped after the plan was accepted. Claude never heard about it, and the note went to the trip-wide tips, which the plan page no longer shows.
- One food search returns at most 20 places, and each is used once. A 10-day trip needs about that many, so Claude had to name more itself, which led to the drops above.
- A long plan can use up the agent's time with its first draft, so nothing the checker found was ever fixed.

## Decision
Claude still makes every planning choice (ADR 0013). Code reports what is missing, and Claude decides what to do about it.

- **Skill:** every day has lunch and dinner at any pace, except when the traveller is on the way. A day without dinner says why in a new `noDinner` field, shown in that day's notes.
- **Long visits:** a visit of 3 hours or more carries `inside`: 3 to 8 timed steps with what to do first, highlights and where to eat. A town or region with sights far apart becomes separate stops instead. Steps show on the trip page, public plans and the PDF guide, and AI edits keep them.
- **Checker**, three new findings Claude must resolve: a day with no dinner and no reason, a long visit with no steps, and a named place the map does not have. Each is about a part missing from the plan, not a judgement. Writing a reason is enough to pass the first.
- **Names are looked up when a plan is submitted**, in a durable step (`agent-names-N`), and not again when it is saved.
- **The first draft always gets one fix turn**, even past the time limit (at most 75 s more).
- **A second food search** for cities with more than 5 days.
- Whatever is still missing at the end is said in that day's notes.

## Limits
- Steps inside a visit come from Claude's knowledge. They are not checked on the map, so the skill asks for names it is confident of and no show times.
- Plans made before this change stay as they are. "Ask Jom" can add a dinner or the steps to them, for 1 AI edit.
- The code fallback planner now plans dinner on relaxed days too. It still plans none on a day trip, and never writes steps.

## Cost (estimate, not measured)
About US$0.01 to 0.02 more per plan for the extra dinners, steps and places, and about US$0.03 more when a fix turn is needed. The US$0.25 cap is unchanged. Google: one more search per city stay over 5 days, plus one lookup for each restaurant Claude replaces.
