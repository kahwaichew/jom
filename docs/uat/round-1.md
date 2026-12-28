# UAT round 1: results

- Dates: informal feedback from Dec 21 to Dec 27, before the planned sessions (Dec 28 to Jan 4). Not counted towards the exit criteria yet.
- Build: whatever was live on https://jom.global on the day of each report, before the fixes listed below. Retest everything on `main` @ `f7a666f` or later.
- Testers: 3 so far (iPhone: 1 (T3), others' devices not recorded). Profiles: elders or kids not recorded, multi-city 1 (T1), dietary need not recorded
  - T1: planned a self-drive Dolomites trip based in Bolzano, pasting her own rough plan (Dec 21)
  - T2: wrote a full guide in 简体中文 for a 10-day Tokyo group trip (Dec 27)
  - T3: created a poll in a group trip, using Jom from the iPhone Home Screen; a friend voted from another phone (Dec 27)
- Facilitator: Chew (feedback passed on in writing; no sessions or recordings)
- Claude spend this round: not recorded

## Results by test case
P = pass, A = pass with assist, F = fail, B = blocked, – = not run. Results come from what testers reported, not from scripted sessions, and every reported result is on a build from before its fix. "Retest" in the pass-rate column means the case must be run again on the current build before it counts. A pass rate is filled in only after that retest.

UAT-108, UAT-120 and UAT-121 were added because of this feedback, so nobody has run them yet.

| ID | T1 | T2 | T3 | T4 | T5 | T6 | Pass rate | Notes and recording timestamps |
|---|---|---|---|---|---|---|---|---|
| UAT-01 | – | – | – | | | | | |
| UAT-02 | – | – | – | | | | | |
| UAT-05 | F |  |  | | | | Retest | T1, Dec 21, build before PR 38/39: pasted her whole rough plan into the trip-form import. The car rental was dropped (no field for it) and many notes showed in red, so they read as errors. Fixed by the new trip flow (PR 38, 39): D1, D3. |
| UAT-06 | – | – | – | | | | | |
| UAT-07 | F |  |  | | | | Retest | T1, Dec 21, same trip: hotel in Bolzano plus 3 self-drive days to the Dolomites became spots near Bolzano; "days per city" could not say "sleep here, go there". Fixed by the day-by-day outline (PR 38, 39): D2, D4. |
| UAT-10 | – | – | – | | | | | |
| UAT-11 | – | – | – | | | | | |
| UAT-12 | – | – | – | | | | | |
| UAT-13 | – | – | – | | | | | |
| UAT-14 | – | – | – | | | | | |
| UAT-15 | – | – | – | | | | | |
| UAT-16 | – | – | – | | | | | |
| UAT-17 | – | – | – | | | | | |
| UAT-18 | – | – | – | | | | | |
| UAT-20 | – | – | – | | | | | |
| UAT-24 | – | – | – | | | | | |
| UAT-25 | – | – | – | | | | | |
| UAT-30 | – | – | – | | | | | |
| UAT-31 | – | – | – | | | | | |
| UAT-40 | – | – | – | | | | | |
| UAT-41 | – | – | – | | | | | |
| UAT-42 | – | – | – | | | | | |
| UAT-59 | – | – | – | | | | | |
| UAT-60 | – | – | – | | | | | |
| UAT-61 | – | – | – | | | | | |
| UAT-62 | – | – | – | | | | | |
| UAT-64 | – | – | – | | | | | |
| UAT-66 | – | – | – | | | | | |
| UAT-67 | – | – | – | | | | | |
| UAT-71 |  |  | F | | | | Retest | T3, Dec 27, iPhone Home Screen app, poll creator: did not see her friend's vote until she refreshed. Her own vote showed on the friend's phone at once. Fixed in PR 67 (D11); retest with UAT-120. |
| UAT-72 |  |  | P | | | | Retest | T3, Dec 27: used Ask the group; asked for "move to another day" and "more time" options (D12). Added in PR 67 with UAT-121, which needs migration 20270101000000_poll_stop_actions.sql. |
| UAT-73 | – | – | – | | | | | |
| UAT-75 | – | – | – | | | | | |
| UAT-76 | – | – | – | | | | | |
| UAT-80 | – | – | – | | | | | |
| UAT-81 | – | – | – | | | | | |
| UAT-82 | – | – | – | | | | | |
| UAT-83 | – | – | – | | | | | |
| UAT-84 | – | – | – | | | | | |
| UAT-89 | – | – | – | | | | | |
| UAT-90 | – | – | – | | | | | |
| UAT-91 | – | – | – | | | | | |
| UAT-93 | – | – | – | | | | | |
| UAT-100 |  | F |  | | | | Retest | T2, Dec 27, 简体中文 full guide on a Tokyo trip: after the loader finished no PDF showed; he had to tap "Make the PDF" and did not know what it was for (D7). PR 65 makes and shows the PDF as soon as the writing finishes. |
| UAT-101 | – | – | – | | | | | |
| UAT-102 | – | – | – | | | | | |
| UAT-103 |  | P |  | | | | Retest | T2, Dec 27: "the photos look fine", would like more attractive photos (D9). PR 66 puts reviewer-rated Wikimedia photos first and adds "attractive wide cover" to this case. |
| UAT-104 | – | – | – | | | | | |
| UAT-107 |  | F |  | | | | Retest | T2, Dec 27: after making the free (basic) PDF he could not get back to the full guide (D5); on returning to the tab the PDF preview was broken (D6); after writing the full guide then the free one, only the free one showed, and the language buttons changed what showed (D8). Fixed in PR 64 and 65 (Basic and Full tabs, each PDF kept). |
| UAT-108 | – | – | – | | | | | |
| UAT-110 | – | – | – | | | | | |
| UAT-111 | – | – | – | | | | | |
| UAT-112 | – | – | – | | | | | |
| UAT-113 | – | – | – | | | | | |
| UAT-114 | – | – | – | | | | | |
| UAT-117 | – | – | – | | | | | |
| UAT-120 | – | – | – | | | | | |

**Should** cases: none run as written. UAT-23 (restaurant ratings, dishes and cheaper ways to travel) and UAT-121 (Ask the group with more time and move) were added from T1's and T3's feedback; run them in the follow-up week.

## Questionnaire
Not collected yet. Send the SUS and the three Jom questions after each tester's follow-up week.

| Tester | SUS (0 to 100) | Would follow plan (1 to 5) | Respected my inputs (1 to 5) | Trust hours and travel (1 to 5) |
|---|---|---|---|---|
| T1 | | | | |
| T2 | | | | |
| T3 | | | | |
| **Average** | | | | |

SUS scoring: for odd questions subtract 1 from the answer; for even questions subtract the answer from 5; add them up and multiply by 2.5.

## Planning agent metrics (from `agent-done` logs)
Not collected for these reports. Fill in from the Inngest runs during the sessions.

| Plans | Accepted by checker | Stopped at a limit | Fell back to code | Avg turns | Avg problems found on first submit | Avg cost (US$) | Max cost (US$) |
|---|---|---|---|---|---|---|---|
| | | | | | | | |

## Defects
None of these was logged as a GitHub issue at the time, so the Issue column holds a local ID. Severity follows the README. "Fixed, retest" means a fix is merged and the reporting case still needs a retest.

| Issue | Test case | Severity | Summary | Status | Fixed in |
|---|---|---|---|---|---|
| D1 | UAT-05 | High | Pasted plan lost the car rental: the form had no field for it | Fixed, retest | [PR 38](https://github.com/kahwaichew/jom/pull/38), [PR 39](https://github.com/kahwaichew/jom/pull/39) |
| D2 | UAT-07 | High | Hotel in Bolzano plus self-drive days to the Dolomites became spots near Bolzano | Fixed, retest | [PR 38](https://github.com/kahwaichew/jom/pull/38), [PR 39](https://github.com/kahwaichew/jom/pull/39) |
| D3 | UAT-05 | Medium | Import notes shown in red read as errors | Fixed, retest | [PR 39](https://github.com/kahwaichew/jom/pull/39) |
| D4 | UAT-06 | Medium | "Start date plus days per city" confusing for travel days, pass-through cities and returning to a city | Fixed, retest | [PR 39](https://github.com/kahwaichew/jom/pull/39) |
| D5 | UAT-107 | High | After making the free PDF, no way back to write the full guide | Fixed, retest | [PR 64](https://github.com/kahwaichew/jom/pull/64) |
| D6 | UAT-107 | High | PDF preview (and Download) broken on returning to the Guide tab | Fixed, retest | [PR 64](https://github.com/kahwaichew/jom/pull/64) |
| D7 | UAT-100 | Medium | After writing the full guide, an extra "Make the PDF" tap was needed and its purpose was unclear | Fixed, retest | [PR 65](https://github.com/kahwaichew/jom/pull/65) |
| D8 | UAT-107 | Medium | Making the free guide after the full one hid the full one; language buttons changed which buttons showed | Fixed, retest | [PR 65](https://github.com/kahwaichew/jom/pull/65) |
| D9 | UAT-103 | Low | Photos fine but could be more attractive | Fixed, retest | [PR 66](https://github.com/kahwaichew/jom/pull/66) |
| D10 | UAT-108 | Low | Suggestion: one or two sentences on a place's history or culture | Fixed, retest | [PR 66](https://github.com/kahwaichew/jom/pull/66) |
| D11 | UAT-71, UAT-120 | High | iPhone Home Screen app: poll creator did not see friends' votes until refreshing | Fixed, retest | [PR 67](https://github.com/kahwaichew/jom/pull/67) |
| D12 | UAT-72, UAT-121 | Low | Suggestion: Ask the group should offer "more time" and "move to another day" | Fixed, retest | [PR 67](https://github.com/kahwaichew/jom/pull/67) |
| D13 | UAT-23 | Low | Had to open Google Maps for every stop to see what it looked like; wanted restaurant ratings and dish photos | Partly fixed: ratings and dish links done, spot photos deferred on cost (ADR 0022) | [PR 36](https://github.com/kahwaichew/jom/pull/36) |
| D14 | UAT-23 | Medium | Plan gave a taxi where a bus plus a short walk worked, with no way to see that option | Fixed, retest | [PR 36](https://github.com/kahwaichew/jom/pull/36) |

## What testers said
- Top 3 quotes (with permission): permission not asked yet.
  - Paraphrased by Chew, not verbatim: T2 said the photos look fine but could be more attractive, and asked for one or two sentences on places with interesting history or culture. T2 asked what the extra PDF button was for.
- "What would stop you using Jom?" themes: not asked yet.

## Decision
- Exit criteria met? No. Every reported case needs a retest on the current build, most must cases are not run, and no survey scores exist yet (see [README](README.md#7-exit-criteria-sign-off)).
- Next step: run the planned round 1 sessions, including retests of UAT-05, 07, 71, 72, 100, 103 and 107, plus first runs of UAT-108, 120 and 121.
