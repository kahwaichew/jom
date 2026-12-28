# UAT round 1: results

- Dates: informal reports Dec 21 and Dec 27, and testers' answers on Dec 28. These came before the planned sessions (Dec 28 to Jan 4), passed on in writing by the facilitator, with no recordings.
- Build: failures from Dec 21 and Dec 27 were on builds before their fixes. Dec 28 answers were on `main` after PRs 64 to 67.
- Testers: 4 (iPhone: 2, Android: 1, Windows: 1). Profiles: elders or kids not recorded, multi-city or self-drive 1 (T1), dietary need not recorded. All four agreed to be quoted; names are kept out of this repo.
  - T1: Chrome on Android. Self-drive Dolomites trip from Bolzano, pasting her own rough plan. Her first try (Dec 21) was before Jom had any way to enter planned details such as a car rental or self-drive day trips; the new trip flow (day-by-day outline, bookings of any kind, PR 38 and 39) was built because of her feedback.
  - T2: Chrome on Windows. Owner of a 10-day Tokyo trip for 8 people; wrote the full guide in English and 简体中文.
  - T3: Home Screen app on iPhone. Joined T2's Tokyo trip with his invite link; polls, Ask the group, receipt scan. Also gave earlier feedback on profile pictures.
  - T4: Home Screen app on iPhone. Same Tokyo trip; checked Where to stay, its booking links, and adding a booked hotel.
- Facilitator: Chew
- Claude spend this round: not recorded

## Results by test case
P = pass, A = pass with assist, F = fail, B = blocked, – = not run. A result from Dec 28 replaces an earlier failure when the tester retested after the fix; the note keeps the history. "Retest" means the only result is from before a fix. Pass rate counts testers with a current result. No must case has 3 testers yet.

| ID | T1 | T2 | T3 | T4 | T5 | T6 | Pass rate | Notes and recording timestamps |
|---|---|---|---|---|---|---|---|---|
| UAT-01 | – | – | – | – |  |  | Not run, accepted by the product owner | Closed without testers: no launch now, round run for the portfolio. |
| UAT-02 | – | – | – | – |  |  | Not run, accepted by the product owner | Closed without testers: no launch now, round run for the portfolio. |
| UAT-05 | P |  |  |  |  |  | 1 of 1 | T1, Dec 21, before the new trip flow existed: Jom had no way to enter a car rental or self-drive days, so she pasted her whole rough plan into the trip-form import. The car rental was dropped and many notes showed in red, so they read as errors (D1, D3). Car rental not yet rechecked on the new flow. Retest Dec 28: the car rental shows in a new plan. D1 closed; the red notes (D3) were not mentioned. Only 1 tester(s); the rest accepted by the product owner (no launch now). |
| UAT-06 | – | – | – | – |  |  | Not run, accepted by the product owner | Closed without testers: no launch now, round run for the portfolio. |
| UAT-07 | P |  |  |  |  |  | 1 of 1 | T1: failed Dec 21 (D2: Bolzano hotel plus self-drive Dolomites days became spots near Bolzano). Retest Dec 28 on the new trip flow (built from her feedback): the Dolomites days are right ("fixed after second try"). Only 1 tester(s); the rest accepted by the product owner (no launch now). |
| UAT-10 | P | P | P | P |  |  | 4 of 4 | T2, Tokyo group trip: plan usable (rated 4 of 5), but two dinners are missing from the plan (D15, fixed in PR 69; retest with UAT-27). Dec 28: all four made a new plan for a trip they would really take: worked (brief "worked" report relayed by the facilitator, Dec 28). Not confirmed separately: plan time, closed days. |
| UAT-11 | – | – | – | – |  |  | Not run, accepted by the product owner | T4 asked for more detail on full-day and long spots (D16, fixed in PR 69; retest with UAT-28). Closed without testers: no launch now, round run for the portfolio. |
| UAT-12 | – | – | – | – |  |  | Not run, accepted by the product owner | Closed without testers: no launch now, round run for the portfolio. |
| UAT-13 | – | – | – | – |  |  | Not run, accepted by the product owner | Closed without testers: no launch now, round run for the portfolio. |
| UAT-14 | – | – | – | – |  |  | Not run, accepted by the product owner | Closed without testers: no launch now, round run for the portfolio. |
| UAT-15 | – | – | – | – |  |  | Not run, accepted by the product owner | Closed without testers: no launch now, round run for the portfolio. |
| UAT-16 | – | – | – | – |  |  | Not run, accepted by the product owner | Closed without testers: no launch now, round run for the portfolio. |
| UAT-17 | F | P | P | P |  |  | 3 of 4 | Dec 28 ratings: T1 3 (she had already planned everything and tried Jom to see what other plan was possible; she kept mostly to her own plan; this rates the new trip flow); T2 4 (two dinners missing, D15); T3 4; T4 4 (full-day and long spots need more detail, D16). T2, T3 and T4 rated the same Tokyo trip. After the fixes (Dec 28) T1 rated 3.5 and T2 4.5; T3 and T4 unchanged at 4. T1 is still under 4, for the same reason, so UAT-17 is 3 of 4 (75%), under the 80% bar. |
| UAT-18 | – | – | – | – |  |  | Not run, accepted by the product owner | Closed without testers: no launch now, round run for the portfolio. |
| UAT-20 |  |  |  | P |  |  | 1 of 1 | T4, iPhone Home Screen, Tokyo stay "Shinjuku Station area", 4 to 13 Dec, 8 adults. Failed Dec 28: the Booking.com link filled the dates and guests but the destination became an unrelated listing name ("Koto-ku Area- House with a spacious living room…"), with no properties found (D17); the Agoda link opened with nothing filled in (D18). Retest Dec 28 after PR 70 and 71: Booking.com now searches the station; T4: "everything looks ok". Agoda opens the whole city, not the area (accepted by the product owner). Only 1 tester(s); the rest accepted by the product owner (no launch now). |
| UAT-24 | – | – | – | – |  |  | Not run, accepted by the product owner | Closed without testers: no launch now, round run for the portfolio. |
| UAT-25 | – | – | – | – |  |  | Not run, accepted by the product owner | Closed without testers: no launch now, round run for the portfolio. |
| UAT-27 | – | – | – | P |  |  | 1 of 1 | Added from D15 (missing dinners). Dec 28, T4 on a new plan: every day has a dinner. D15 closed. Only 1 tester(s); the rest accepted by the product owner (no launch now). |
| UAT-28 | – | – | – | P |  |  | 1 of 1 | Added from D16 (long visits need detail). Dec 28, T4 on a new plan: long stops list what to do inside. D16 closed. Not confirmed: the same steps in the PDF guide. Only 1 tester(s); the rest accepted by the product owner (no launch now). |
| UAT-29 | – | – | – | – |  |  | Not run, accepted by the product owner | Added Dec 28 from the product owner's Yunnan test. Not run yet. Closed without testers: no launch now, round run for the portfolio. |
| UAT-30 | P | P | P | P |  |  | 4 of 4 | Dec 28: all four asked Jom to make one day more relaxed: worked (brief "worked" report relayed by the facilitator, Dec 28). |
| UAT-31 | P | P | P | P |  |  | 4 of 4 | Dec 28: all four replaced a stop, then undid it: worked (brief "worked" report relayed by the facilitator, Dec 28). |
| UAT-34 | – | – | – | – |  |  | Not run, accepted by the product owner | Added Dec 28 from the product owner's Yunnan test. Not run yet. Closed without testers: no launch now, round run for the portfolio. |
| UAT-35 | – | – | – | – |  |  | Not run, accepted by the product owner | Added Dec 28 from the product owner's Yunnan test. Not run yet. Closed without testers: no launch now, round run for the portfolio. |
| UAT-36 | – | – | – | – |  |  | Not run, accepted by the product owner | Added Dec 28 from the product owner's Yunnan test. Not run yet. Closed without testers: no launch now, round run for the portfolio. |
| UAT-40 | – | – | – | – |  |  | Not run, accepted by the product owner | Dec 28: all four saved places from a RedNote or Instagram link: worked. Not marked, because the screenshot-only path in this case was not tried. Closed without testers: no launch now, round run for the portfolio. |
| UAT-41 | – | – | – | – |  |  | Not run, accepted by the product owner | Closed without testers: no launch now, round run for the portfolio. |
| UAT-42 | – | – | – | – |  |  | Not run, accepted by the product owner | Closed without testers: no launch now, round run for the portfolio. |
| UAT-59 | – | – | – | – |  |  | Not run, accepted by the product owner | Closed without testers: no launch now, round run for the portfolio. |
| UAT-60 | P | P | P | P |  |  | 4 of 4 | Dec 28: all four invited a friend: worked (brief "worked" report relayed by the facilitator, Dec 28). |
| UAT-61 | – | – | – | – |  |  | Not run, accepted by the product owner | Dec 28: friends joined from the invites (task 5), but the friend's side was not reported per person. Not marked. Closed without testers: no launch now, round run for the portfolio. |
| UAT-62 | – | – | – | – |  |  | Not run, accepted by the product owner | Closed without testers: no launch now, round run for the portfolio. |
| UAT-64 | – | – | – | – |  |  | Not run, accepted by the product owner | Closed without testers: no launch now, round run for the portfolio. |
| UAT-66 | P | P | P | P |  |  | 4 of 4 | Dec 28: all four sent messages in the trip chat: worked (brief "worked" report relayed by the facilitator, Dec 28). Joined and left lines not confirmed separately. |
| UAT-67 | – | – | – | – |  |  | Not run, accepted by the product owner | Closed without testers: no launch now, round run for the portfolio. |
| UAT-71 |  |  | P |  |  |  | 1 of 1 | T3, iPhone Home Screen app, poll creator: failed Dec 27 (D11: friend's vote not shown until refresh). Retest Dec 28 after PR 67: "the poll looks ok now". Only 1 tester(s); the rest accepted by the product owner (no launch now). |
| UAT-72 |  |  | P |  |  |  | 1 of 1 | T3, Dec 27: used Ask the group and asked for "more time" and "move to another day" options (D12). Added in PR 67; see UAT-121. Only 1 tester(s); the rest accepted by the product owner (no launch now). |
| UAT-73 | – | – | – | – |  |  | Not run, accepted by the product owner | Closed without testers: no launch now, round run for the portfolio. |
| UAT-75 | – | – | – | – |  |  | Not run, accepted by the product owner | Closed without testers: no launch now, round run for the portfolio. |
| UAT-76 | – | – | – | – |  |  | Not run, accepted by the product owner | Closed without testers: no launch now, round run for the portfolio. |
| UAT-80 | P | P | P | P |  |  | 4 of 4 | Dec 28: all four added a shared expense and split it: worked (brief "worked" report relayed by the facilitator, Dec 28). |
| UAT-81 | – | – | – | – |  |  | Not run, accepted by the product owner | Closed without testers: no launch now, round run for the portfolio. |
| UAT-82 | – | – | – | – |  |  | Not run, accepted by the product owner | Closed without testers: no launch now, round run for the portfolio. |
| UAT-83 | P | P | P | P |  |  | 4 of 4 | Dec 28: all four settled up: worked (brief "worked" report relayed by the facilitator, Dec 28). The double-marking check not confirmed separately. |
| UAT-84 | – | – | – | – |  |  | Not run, accepted by the product owner | Closed without testers: no launch now, round run for the portfolio. |
| UAT-89 | – | – | – | – |  |  | Not run, accepted by the product owner | Closed without testers: no launch now, round run for the portfolio. |
| UAT-90 | – | – | – | – |  |  | Not run, accepted by the product owner | Dec 28: settling up (task 6) went through the ready step for all four, but its details were not reported. Not marked. Closed without testers: no launch now, round run for the portfolio. |
| UAT-91 | – | – | – | – |  |  | Not run, accepted by the product owner | Closed without testers: no launch now, round run for the portfolio. |
| UAT-93 |  |  | P |  |  |  | 1 of 1 | T3, Dec 28: scanned a receipt; "working fine". Item-level accuracy not reported. Only 1 tester(s); the rest accepted by the product owner (no launch now). |
| UAT-100 |  | P |  |  |  |  | 1 of 1 | T2, Dec 27, 简体中文 full guide on the Tokyo trip: after the loader finished no PDF showed; he had to tap "Make the PDF" and did not know what it was for (D7). Fixed in PR 65; the automatic PDF has not been confirmed in a retest yet. Retest Dec 28: the full guide's PDF appears by itself. D7 closed. Only 1 tester(s); the rest accepted by the product owner (no launch now). |
| UAT-101 |  | – |  |  |  |  | Not run, accepted by the product owner | T2 has not booked a hotel, so the hotel part can't be checked on his trip. Places, times and tickets against the plan: not reported yet. Closed without testers: no launch now, round run for the portfolio. |
| UAT-102 |  | P |  |  |  |  | 1 of 1 | T2, Dec 28: "the Chinese guide looks fine". No check reported on lines starting with punctuation. Only 1 tester(s); the rest accepted by the product owner (no launch now). |
| UAT-103 |  | P |  |  |  |  | 1 of 1 | T2: "fine" on Dec 27, wanted more attractive photos (D9). Retest Dec 28 after PR 66: "the new photos look more attractive now". Only 1 tester(s); the rest accepted by the product owner (no launch now). |
| UAT-104 |  | P |  |  |  |  | 1 of 1 | T2, Dec 28: shares to WhatsApp and WeChat. Done on Chrome on Windows, not a phone; links on place names not checked. Only 1 tester(s); the rest accepted by the product owner (no launch now). |
| UAT-107 |  | P |  |  |  |  | 1 of 1 | T2: failed Dec 27 (D5, D6, D8: full guide unreachable after the free PDF, broken preview on return, free guide hid the full one). Retest Dec 28 after PR 64 and 65: "both guides show now". Only 1 tester(s); the rest accepted by the product owner (no launch now). |
| UAT-108 |  | P |  |  |  |  | 1 of 1 | Added from T2's suggestion (D10). Dec 28: "The story" lines are true (T2). Only 1 tester(s); the rest accepted by the product owner (no launch now). |
| UAT-110 | – | – | – | – |  |  | Not run, accepted by the product owner | Closed without testers: no launch now, round run for the portfolio. |
| UAT-111 | P | P | P | P |  |  | 4 of 4 | Dec 28: all four shared a plan publicly and opened the link signed out: worked (brief "worked" report relayed by the facilitator, Dec 28). |
| UAT-112 | – | – | – | – |  |  | Not run, accepted by the product owner | Closed without testers: no launch now, round run for the portfolio. |
| UAT-113 | – | – | – | – |  |  | Not run, accepted by the product owner | Closed without testers: no launch now, round run for the portfolio. |
| UAT-114 | – | – | – | – |  |  | Not run, accepted by the product owner | Closed without testers: no launch now, round run for the portfolio. |
| UAT-117 | – | – | – | – |  |  | Not run, accepted by the product owner | Closed without testers: no launch now, round run for the portfolio. |
| UAT-120 |  |  | P |  |  |  | 1 of 1 | T3, Dec 28, iPhone Home Screen app, after PR 67: votes now show ("the poll looks ok now"). Only 1 tester(s); the rest accepted by the product owner (no launch now). |
| UAT-122 |  |  |  | P |  |  | 1 of 1 | T4, Dec 28: after adding the booked hotel, the plan still asked "Booked your hotel?", still suggested where to stay, and showed a "Your stay" card that only opened Where to stay; no head-out or back times (D20). Retest after PR 72: "everything looks ok". Only 1 tester(s); the rest accepted by the product owner (no launch now). |
| UAT-123 | – | – | – | – |  |  | Not run, accepted by the product owner | Closed without testers: no launch now, round run for the portfolio. |

**Should** cases run:

| ID | T1 | T2 | T3 | T4 | T5 | T6 | Pass rate | Notes |
|---|---|---|---|---|---|---|---|---|
| UAT-121 | | | P | | | | 1 of 1 | T3, Dec 28: "Move it to another day works". |

UAT-23 (restaurant ratings, dishes and cheaper ways to travel) was added from T1's Dec 21 feedback and has not been run yet.

## Facilitator checks
- Dec 28: the facilitator re-created the Yunnan trip from a pasted timetable after its own fix, and set up the Google usage limits. These are not tester results.

## Questionnaire
The SUS was not collected: the round was closed before the follow-up week (see Decision). The two plan questions were asked on Dec 28. The facilitator asked "respected my inputs" and "trust the hours and travel times" together, and each tester gave one score, recorded once below.

| Tester | SUS (0 to 100) | Would follow plan (1 to 5) | Respected inputs and trust hours and travel, one combined score (1 to 5) |
|---|---|---|---|
| T1 | not collected | 3.5 (was 3) | 4 |
| T2 | not collected | 4.5 (was 4) | 5 |
| T3 | not collected | 4 | 5 |
| T4 | not collected | 4 | 4 |
| **Average** | | **4.0** (was 3.75) | **4.5** |

"Would follow plan" meets the target of 4. T1's 3.5 rates the new trip flow: she came with everything already planned, tried Jom to see what other plan was possible, and stayed mostly with her own.

SUS scoring: for odd questions subtract 1 from the answer; for even questions subtract the answer from 5; add them up and multiply by 2.5.

## Planning agent metrics (from `agent-done` logs)
Not collected for these reports. Fill in from the Inngest runs during the sessions.

| Plans | Accepted by checker | Stopped at a limit | Fell back to code | Avg turns | Avg problems found on first submit | Avg cost (US$) | Max cost (US$) |
|---|---|---|---|---|---|---|---|
| | | | | | | | |

## Defects
None of these is a GitHub issue yet, so the Issue column holds a local ID. Severity follows the README.

| Issue | Test case | Severity | Summary | Status | Fixed in |
|---|---|---|---|---|---|
| D1 | UAT-05 | High | Pasted plan lost the car rental: the form had no field for it | Closed (T1 retest passed) | [PR 38](https://github.com/kahwaichew/jom/pull/38), [PR 39](https://github.com/kahwaichew/jom/pull/39) |
| D2 | UAT-07 | High | Hotel in Bolzano plus self-drive days to the Dolomites became spots near Bolzano | Closed (T1 retest passed) | [PR 38](https://github.com/kahwaichew/jom/pull/38), [PR 39](https://github.com/kahwaichew/jom/pull/39) |
| D3 | UAT-05 | Medium | Import notes shown in red read as errors | Fixed, not retested (accepted by the product owner) | [PR 39](https://github.com/kahwaichew/jom/pull/39) |
| D4 | UAT-06 | Medium | "Start date plus days per city" was confusing for travel days, pass-through cities and returning to a city | Fixed, not retested (accepted by the product owner) | [PR 39](https://github.com/kahwaichew/jom/pull/39) |
| D5 | UAT-107 | High | After making the free PDF, there was no way back to write the full guide | Closed (T2 retest passed) | [PR 64](https://github.com/kahwaichew/jom/pull/64) |
| D6 | UAT-107 | High | PDF preview (and Download) was broken on returning to the Guide tab | Closed (T2 retest passed) | [PR 64](https://github.com/kahwaichew/jom/pull/64) |
| D7 | UAT-100 | Medium | After writing the full guide, an extra "Make the PDF" tap was needed and its purpose was unclear | Closed (T2 retest passed) | [PR 65](https://github.com/kahwaichew/jom/pull/65) |
| D8 | UAT-107 | Medium | Making the free guide after the full one hid the full one; language buttons changed which buttons showed | Closed (T2 retest passed) | [PR 65](https://github.com/kahwaichew/jom/pull/65) |
| D9 | UAT-103 | Low | Photos fine but could be more attractive | Closed (T2 retest passed) | [PR 66](https://github.com/kahwaichew/jom/pull/66) |
| D10 | UAT-108 | Low | Suggestion: one or two sentences on a place's history or culture | Closed (T2 retest passed) | [PR 66](https://github.com/kahwaichew/jom/pull/66) |
| D11 | UAT-71, UAT-120 | High | iPhone Home Screen app: poll creator did not see friends' votes until refreshing | Closed (T3 retest passed) | [PR 67](https://github.com/kahwaichew/jom/pull/67) |
| D12 | UAT-72, UAT-121 | Low | Suggestion: Ask the group should offer "more time" and "move to another day" | Closed (T3 retest passed) | [PR 67](https://github.com/kahwaichew/jom/pull/67) |
| D13 | UAT-23 | Low | Had to open Google Maps for every stop to see what it looked like; wanted restaurant ratings and dish photos | Partly fixed: ratings and dish links done, spot photos deferred on cost (ADR 0022) | [PR 36](https://github.com/kahwaichew/jom/pull/36) |
| D14 | UAT-23 | Medium | Plan gave a taxi where a bus plus a short walk worked, with no way to see that option | Fixed, not retested (accepted by the product owner) | [PR 36](https://github.com/kahwaichew/jom/pull/36) |
| D15 | UAT-10, UAT-27 | Medium | Tokyo plan is missing two dinners | Closed (T4 retest passed) | [PR 69](https://github.com/kahwaichew/jom/pull/69) |
| D16 | UAT-11, UAT-28 | Medium | Spots that take a full day or long hours need more detail | Closed (T4 retest passed) | [PR 69](https://github.com/kahwaichew/jom/pull/69) |
| D17 | UAT-20 | High | Booking.com link: destination filled with an unrelated listing name instead of the stay area (Shinjuku Station area), so no properties found | Closed (T4 retest passed) | [PR 70](https://github.com/kahwaichew/jom/pull/70), [PR 71](https://github.com/kahwaichew/jom/pull/71) |
| D18 | UAT-20 | High | Agoda link opens Agoda with no destination, dates or guests filled in | Fixed: Agoda now opens the right city with dates and guests, not the area (accepted); Agoda not separately checked (accepted by the product owner) | [PR 70](https://github.com/kahwaichew/jom/pull/70) |
| D19 | UAT-17 | – | Withdrawn: T1 had already planned everything and tried Jom to see what other plan was possible. Not a defect or a feature request. | Withdrawn | |
| D20 | UAT-122 | Medium | After adding a booked hotel, the plan still asked "Booked your hotel?" and suggested where to stay; the "Your stay" card only opened Where to stay; no time to head out or be back | Closed (T4 retest passed) | [PR 72](https://github.com/kahwaichew/jom/pull/72) |

## What testers said
All four agreed to be quoted, anonymously here. Quotes are as relayed by the facilitator.
- T1 (rated 3, then 3.5): "Because I already have my plan, I need another suggestion or more options to choose from only." The facilitator clarified that she meant she wanted to see what other plan she could have, not more options inside Jom.
- T2 (rated 4): "There are two dinner missing in the plan." Also "the new photos look more attractive now".
- T3 (rated 4): "The poll looks ok now. Move it to another day works."
- T4 (rated 4): "Some spots that take full day or long hours need to be details."
- "What would stop you using Jom?" All four gave nearly the same answer: worry about credit use, because nearly every action seems to cost a credit (AI edit). This is the main finding of the round, for the pricing and subscription work.

## Decision
- Round 1 is **closed for the portfolio**, not for a launch (product owner, Dec 28). There is no public launch planned now; spending and the subscription plan will be worked out first.
- Coverage: 9 of 65 must cases were run by 3 or more testers, and 8 of them passed for at least 80% of testers. UAT-17 ("would follow this plan") was 3 of 4 (75%), with an average of 4.0. 16 must cases have 1 or 2 testers, and the rest were not run. The product owner accepted all of these without further testing; they are recorded as such above, not as passes.
- Of the 20 defects reported, 15 are closed after a tester's retest, 4 are fixed but not retested (D3, D4, D14, D18; accepted by the product owner), D19 was withdrawn (not a defect), and D13 is partly fixed (spot photos deferred on cost). No Critical or High defect is open. No Critical or High defect is open.
- Not collected: SUS, planning-agent metrics.
- Before any public launch: run every must case that has fewer than 3 testers, collect the SUS, and revisit credit use, the main thing that would stop testers using Jom.
