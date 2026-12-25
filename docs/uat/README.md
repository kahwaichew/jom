# User acceptance testing (UAT)

UAT answers one question before launch: **does Jom do what real self travellers need, in their hands, on their phones?** Unit tests and evals check the code and the AI. UAT checks the product against its acceptance criteria, with people who did not build it.

This folder is the formal record: the plan (this page), the test cases, each round's results, and the sign-off. Keep everything here, so the case study can link to it.

| File | What it is |
|---|---|
| [README.md](README.md) | The UAT plan: scope, roles, entry and exit criteria, process |
| [test-cases.md](test-cases.md) | Test cases with acceptance criteria, numbered `UAT-xx` |
| [round-template.md](round-template.md) | Copy once per round to `round-1.md`, `round-2.md`, ... and fill in |
| [sign-off.md](sign-off.md) | The go/no-go decision and who made it |

## 1. Scope
In scope for round 1 (the public launch, phases 1 to 5):
- Sign-in (Google, email link), the sign-in page, Me and its sections
- New trip: "I have a plan or bookings" (paste or attach) and "Start from scratch", the day-by-day outline, bookings of any kind including car rentals, traveller notes, limits
- Planning: the planning agent (ADR 0021) and its checker, its fallback, live progress, time limits and Try again (ADR 0031), plan quality
- Plan, Map and Where to stay screens; restaurant ratings, dishes and cheaper ways to travel (ADR 0022); booking links; deleting a trip
- AI edits: Ask Jom, stop actions, Add a place, Undo
- Saving spots from a RedNote or Instagram link or screenshots (ADR 0035 to 0037)
- Trip groups: invites (including into the home-screen app), chat, polls, Ask the group, notifications, profile pictures
- Split bill: Budget tab, currencies, ready to settle, receipt scan
- PDF travel guide (English and Chinese)
- Public plans: Share publicly, Explore, likes, comments, copies, stamps and badges
- Install as an app, and open a plan offline
- Limits, cost confirm sheets, refunds on failure; feedback and delete account

Out of scope: Jom Plus payments and the paid tier; native apps; load testing; security testing; mainland China plans unless the Amap key is live on the tested build.

## 2. Roles
| Role | Who | Does |
|---|---|---|
| Product owner | Chew | Approves the test cases, triages defects, signs off |
| UAT coordinator | Chew (Claude prepares material) | Recruits testers, runs sessions, records results |
| Testers | 5 to 8 people who plan their own trips, plus 1 pilot whose results are not counted | Run the scenarios on their own phones and think aloud |
| Developer | Claude (PRs reviewed by Chew) | Fixes defects between rounds |

Testers should be a mix: at least 1 person who travels with elders or children, 1 who plans multi-city trips, 1 with a dietary need (halal, vegetarian or an allergy), and both iPhone and Android users. Five testers find most usability problems; more than 8 adds little per round.

## 3. Environment and data
- Production build at https://jom.global, one test account per tester. Raise their limits with `quota_overrides` (README), so limits don't block testing.
- Real keys (Claude, Google Maps). Note the build's git SHA in each round's results.
- Each tester plans a real trip they are considering, plus the fixed scenarios in the test cases. Real trips find the problems scripted ones miss.
- Budget: about US$0.10 to 0.16 per agent plan (capped at US$0.25) and about US$0.02 per AI edit, guide or receipt scan. A round of 6 testers × 3 plans × 4 edits is about US$3 to 4 of Claude. The rest of the US$20 can go on small thank-you vouchers for testers.

## 4. Entry criteria (start a round only when all are true)
- All CI checks green on `main`: lint, typecheck, unit tests, database (RLS) tests.
- The planner eval set (B9) has been run on this build, and no case is worse than the last accepted run.
- No open **Critical** or **High** defects from the previous round.
- Sentry and the Inngest dashboard are reachable, to look into failures during the sessions.
- Test cases approved by Chew for this round.

## 5. How a round runs
There are too many cases for one sitting, so each tester covers them in three parts. Every **must** case should be run by at least 3 testers in a round.

| Part | Who | Cases |
|---|---|---|
| A. Solo session (45 to 60 min, video call) | Each tester | UAT-01 or 02 and UAT-05 or 06 (alternate, so each gets at least 3 testers), 10 to 17, 20, 21, 30, 31, 40, 44 |
| B. Pair session (45 min, two testers or tester plus facilitator on two phones) | Pairs | UAT-59 to 79 (groups), 80 to 95 (split bill), 110 to 113 (public plans) |
| C. Follow-up week (on their own) | Each tester | A real trip they're considering; UAT-03, 07, 22, 23, 24, 32, 100 to 107, 114 to 119, 43 |
| D. Facilitator checks | Chew | UAT-08, 09, 18, 19, 25, 26, 41, 42, 45, and any case no tester reached |

Each session goes like this:
1. **Consent and setup** (5 min): explain they are testing the app, not being tested; ask to record the screen; send the invite link.
2. **Scenarios** (30 to 40 min): give each task as a goal ("Plan 4 days in Da Nang for you and your parents, relaxed pace"), not as steps. The tester thinks aloud. Don't help unless they are stuck for over 2 minutes; if you help, note it as an assist.
3. **Questionnaire** (after the follow-up week, 5 min): the System Usability Scale (10 standard questions, score 0 to 100), plus three Jom questions on a 1 to 5 scale:
   - "I would follow this plan on my trip."
   - "The plan respected what I told it (pace, budget, diet, bookings)."
   - "I trust the opening hours and travel times."
4. **Debrief** (5 min): "What would stop you from using Jom for your next trip?"

The recruiting message, consent wording and word-for-word session script are kept with the facilitator's notes, outside the repo. Test cases, results and sign-off live only here.

Record each test case as **Pass**, **Pass with assist**, **Fail** or **Blocked**, with a link to the timestamp in the recording.

## 6. Defects
| Severity | Meaning | Must fix before sign-off? |
|---|---|---|
| Critical | Data loss, wrong charge, can't sign in, plan never arrives | Yes |
| High | A main task fails or the plan is wrong in a way a traveller would act on (closed place, missed train) | Yes |
| Medium | A task succeeds with difficulty or confusion | Fix or accept with a reason |
| Low | Cosmetic, copy, polish | Backlog |

Log each defect as a GitHub issue labelled `uat`, with `round-N`, the test case id, its severity, the steps, and the trip id. Link the fixing PR from the issue.

## 7. Exit criteria (sign-off)
A round passes, and Jom can launch, when:
- Every **must** test case passes (with or without assist) for at least 80% of testers, and every Critical and High defect is fixed and retested.
- The average SUS score is **68 or more** (the industry average; 80+ is excellent).
- "I would follow this plan" averages **4 or more out of 5**.
- Agent plans: at least 90% are accepted by the checker on their own (from `agent-done` logs during the round), and no tester found a closed place or a missed ticket in a final plan.
- Chew signs [sign-off.md](sign-off.md).

If a round fails, fix the defects, then run round 2 with at least 3 new testers plus 2 from round 1.

## 8. Schedule
| Step | When (proposed) |
|---|---|
| Approve test cases, recruit testers | Dec 25 to 27 |
| Pilot session (not counted) | Dec 27 |
| Round 1: parts A to D | Dec 28 to Jan 4 |
| Fix Critical and High defects | Jan 5 to 9 |
| Round 2 (retest and new testers), sign-off | Jan 10 to 11 |

## For the case study
Show the process, not only the result: the test case table, one round's results with real numbers (task success, SUS, plan trust), two or three defects found and how they were fixed (link the PRs), the before and after screenshots, and the signed exit decision.
