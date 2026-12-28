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
| UAT-01 | – | – | – | – | | | | |
| UAT-02 | – | – | – | – | | | | |
| UAT-05 | P |  |  |  |  |  | 1 of 1 | T1, Dec 21, before the new trip flow existed: Jom had no way to enter a car rental or self-drive days, so she pasted her whole rough plan into the trip-form import. The car rental was dropped and many notes showed in red, so they read as errors (D1, D3). Car rental not yet rechecked on the new flow. Retest Dec 28: the car rental shows in a new plan. D1 closed; the red notes (D3) were not mentioned. |
| UAT-06 | – | – | – | – | | | | |
| UAT-07 | P |  |  |  | | | 1 of 1 | T1: failed Dec 21 (D2: Bolzano hotel plus self-drive Dolomites days became spots near Bolzano). Retest Dec 28 on the new trip flow (built from her feedback): the Dolomites days are right ("fixed after second try"). |
| UAT-10 | P | P | P | P |  |  | 4 of 4 | T2, Tokyo group trip: plan usable (rated 4 of 5), but two dinners are missing from the plan (D15, fixed in PR 69; retest with UAT-27). Dec 28: all four made a new plan for a trip they would really take: worked (brief "worked" report relayed by the facilitator, Dec 28). Not confirmed separately: plan time, closed days. |
| UAT-11 | – | – | – | – | | | | T4 asked for more detail on full-day and long spots (D16, fixed in PR 69; retest with UAT-28). |
| UAT-12 | – | – | – | – | | | | |
| UAT-13 | – | – | – | – | | | | |
| UAT-14 | – | – | – | – | | | | |
| UAT-15 | – | – | – | – | | | | |
| UAT-16 | – | – | – | – | | | | |
| UAT-17 | F | P | P | P | | | 3 of 4 | Dec 28 ratings: T1 3 ("I already have my plan, I need another suggestion or more options to choose from", D19; this rates the plan from the new trip flow: she already had her own plan, used Jom to look for new possibilities, and kept mostly to her own plan); T2 4 (two dinners missing, D15); T3 4; T4 4 (full-day and long spots need more detail, D16). T2, T3 and T4 rated the same Tokyo trip. After the fixes (Dec 28) T1 rated 3.5 and T2 4.5; T3 and T4 unchanged at 4. T1 is still under 4, for the same reason. |
| UAT-18 | – | – | – | – | | | | |
| UAT-20 |  |  |  | P | | | 1 of 1 | T4, iPhone Home Screen, Tokyo stay "Shinjuku Station area", 4 to 13 Dec, 8 adults. Failed Dec 28: the Booking.com link filled the dates and guests but the destination became an unrelated listing name ("Koto-ku Area- House with a spacious living room…"), with no properties found (D17); the Agoda link opened with nothing filled in (D18). Retest Dec 28 after PR 70 and 71: Booking.com now searches the station; T4: "everything looks ok". Agoda opens the whole city, not the area (accepted by the product owner). |
| UAT-24 | – | – | – | – | | | | |
| UAT-25 | – | – | – | – | | | | |
| UAT-27 | – | – | – | P |  |  | 1 of 1 | Added from D15 (missing dinners). Dec 28, T4 on a new plan: every day has a dinner. D15 closed. |
| UAT-28 | – | – | – | P |  |  | 1 of 1 | Added from D16 (long visits need detail). Dec 28, T4 on a new plan: long stops list what to do inside. D16 closed. Not confirmed: the same steps in the PDF guide. |
| UAT-29 | – | – | – | – | | | | Added Dec 28 from the product owner's Yunnan test. Not run yet. |
| UAT-30 | P | P | P | P |  |  | 4 of 4 | Dec 28: all four asked Jom to make one day more relaxed: worked (brief "worked" report relayed by the facilitator, Dec 28). |
| UAT-31 | P | P | P | P |  |  | 4 of 4 | Dec 28: all four replaced a stop, then undid it: worked (brief "worked" report relayed by the facilitator, Dec 28). |
| UAT-34 | – | – | – | – | | | | Added Dec 28 from the product owner's Yunnan test. Not run yet. |
| UAT-35 | – | – | – | – | | | | Added Dec 28 from the product owner's Yunnan test. Not run yet. |
| UAT-36 | – | – | – | – | | | | Added Dec 28 from the product owner's Yunnan test. Not run yet. |
| UAT-40 | – | – | – | – |  |  |  | Dec 28: all four saved places from a RedNote or Instagram link: worked. Not marked, because the screenshot-only path in this case was not tried. |
| UAT-41 | – | – | – | – | | | | |
| UAT-42 | – | – | – | – | | | | |
| UAT-59 | – | – | – | – | | | | |
| UAT-60 | P | P | P | P |  |  | 4 of 4 | Dec 28: all four invited a friend: worked (brief "worked" report relayed by the facilitator, Dec 28). |
| UAT-61 | – | – | – | – |  |  |  | Dec 28: friends joined from the invites (task 5), but the friend's side was not reported per person. Not marked. |
| UAT-62 | – | – | – | – | | | | |
| UAT-64 | – | – | – | – | | | | |
| UAT-66 | P | P | P | P |  |  | 4 of 4 | Dec 28: all four sent messages in the trip chat: worked (brief "worked" report relayed by the facilitator, Dec 28). Joined and left lines not confirmed separately. |
| UAT-67 | – | – | – | – | | | | |
| UAT-71 |  |  | P |  | | | 1 of 1 | T3, iPhone Home Screen app, poll creator: failed Dec 27 (D11: friend's vote not shown until refresh). Retest Dec 28 after PR 67: "the poll looks ok now". |
| UAT-72 |  |  | P |  | | | 1 of 1 | T3, Dec 27: used Ask the group and asked for "more time" and "move to another day" options (D12). Added in PR 67; see UAT-121. |
| UAT-73 | – | – | – | – | | | | |
| UAT-75 | – | – | – | – | | | | |
| UAT-76 | – | – | – | – | | | | |
| UAT-80 | P | P | P | P |  |  | 4 of 4 | Dec 28: all four added a shared expense and split it: worked (brief "worked" report relayed by the facilitator, Dec 28). |
| UAT-81 | – | – | – | – | | | | |
| UAT-82 | – | – | – | – | | | | |
| UAT-83 | P | P | P | P |  |  | 4 of 4 | Dec 28: all four settled up: worked (brief "worked" report relayed by the facilitator, Dec 28). The double-marking check not confirmed separately. |
| UAT-84 | – | – | – | – | | | | |
| UAT-89 | – | – | – | – | | | | |
| UAT-90 | – | – | – | – |  |  |  | Dec 28: settling up (task 6) went through the ready step for all four, but its details were not reported. Not marked. |
| UAT-91 | – | – | – | – | | | | |
| UAT-93 |  |  | P |  | | | 1 of 1 | T3, Dec 28: scanned a receipt; "working fine". Item-level accuracy not reported. |
| UAT-100 |  | P |  |  |  |  | 1 of 1 | T2, Dec 27, 简体中文 full guide on the Tokyo trip: after the loader finished no PDF showed; he had to tap "Make the PDF" and did not know what it was for (D7). Fixed in PR 65; the automatic PDF has not been confirmed in a retest yet. Retest Dec 28: the full guide's PDF appears by itself. D7 closed. |
| UAT-101 |  | – |  |  | | |  | T2 has not booked a hotel, so the hotel part can't be checked on his trip. Places, times and tickets against the plan: not reported yet. |
| UAT-102 |  | P |  |  | | | 1 of 1 | T2, Dec 28: "the Chinese guide looks fine". No check reported on lines starting with punctuation. |
| UAT-103 |  | P |  |  | | | 1 of 1 | T2: "fine" on Dec 27, wanted more attractive photos (D9). Retest Dec 28 after PR 66: "the new photos look more attractive now". |
| UAT-104 |  | P |  |  | | | 1 of 1 | T2, Dec 28: shares to WhatsApp and WeChat. Done on Chrome on Windows, not a phone; links on place names not checked. |
| UAT-107 |  | P |  |  | | | 1 of 1 | T2: failed Dec 27 (D5, D6, D8: full guide unreachable after the free PDF, broken preview on return, free guide hid the full one). Retest Dec 28 after PR 64 and 65: "both guides show now". |
| UAT-108 |  | P |  |  |  |  | 1 of 1 | Added from T2's suggestion (D10). Dec 28: "The story" lines are true (T2). |
| UAT-110 | – | – | – | – | | | | |
| UAT-111 | P | P | P | P |  |  | 4 of 4 | Dec 28: all four shared a plan publicly and opened the link signed out: worked (brief "worked" report relayed by the facilitator, Dec 28). |
| UAT-112 | – | – | – | – | | | | |
| UAT-113 | – | – | – | – | | | | |
| UAT-114 | – | – | – | – | | | | |
| UAT-117 | – | – | – | – | | | | |
| UAT-120 |  |  | P |  | | | 1 of 1 | T3, Dec 28, iPhone Home Screen app, after PR 67: votes now show ("the poll looks ok now"). |
| UAT-122 |  |  |  | P | | | 1 of 1 | T4, Dec 28: after adding the booked hotel, the plan still asked "Booked your hotel?", still suggested where to stay, and showed a "Your stay" card that only opened Where to stay; no head-out or back times (D20). Retest after PR 72: "everything looks ok". |
| UAT-123 | – | – | – | – | | | | |

**Should** cases run:

| ID | T1 | T2 | T3 | T4 | T5 | T6 | Pass rate | Notes |
|---|---|---|---|---|---|---|---|---|
| UAT-121 | | | P | | | | 1 of 1 | T3, Dec 28: "Move it to another day works". |

UAT-23 (restaurant ratings, dishes and cheaper ways to travel) was added from T1's Dec 21 feedback and has not been run yet.

## Facilitator checks
- Dec 28: the facilitator re-created the Yunnan trip from a pasted timetable after its own fix, and set up the Google usage limits. These are not tester results.

## Questionnaire
The SUS has not been collected yet. Send it after each tester's follow-up week. "Would follow plan" is the rating each tester gave on Dec 28.

| Tester | SUS (0 to 100) | Would follow plan (1 to 5) | Respected my inputs (1 to 5) | Trust hours and travel (1 to 5) |
|---|---|---|---|---|
| T1 | | 3.5 (was 3) | | |
| T2 | | 4.5 (was 4) | | |
| T3 | | 4 | | |
| T4 | | 4 | | |
| **Average** | | 4.0 (was 3.75) | | |

The target for "would follow plan" is 4 or more. After the fixes the average is 4.0 (was 3.75), which meets it. "Respected my inputs" and "trust hours and travel" were asked on Dec 28 but the answers are not in yet. T1's 3 rates the new trip flow: she came with a finished plan of her own, was looking for new possibilities, and stayed mostly with her own plan (D19).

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
| D3 | UAT-05 | Medium | Import notes shown in red read as errors | Fixed, retest | [PR 39](https://github.com/kahwaichew/jom/pull/39) |
| D4 | UAT-06 | Medium | "Start date plus days per city" was confusing for travel days, pass-through cities and returning to a city | Fixed, retest | [PR 39](https://github.com/kahwaichew/jom/pull/39) |
| D5 | UAT-107 | High | After making the free PDF, there was no way back to write the full guide | Closed (T2 retest passed) | [PR 64](https://github.com/kahwaichew/jom/pull/64) |
| D6 | UAT-107 | High | PDF preview (and Download) was broken on returning to the Guide tab | Closed (T2 retest passed) | [PR 64](https://github.com/kahwaichew/jom/pull/64) |
| D7 | UAT-100 | Medium | After writing the full guide, an extra "Make the PDF" tap was needed and its purpose was unclear | Closed (T2 retest passed) | [PR 65](https://github.com/kahwaichew/jom/pull/65) |
| D8 | UAT-107 | Medium | Making the free guide after the full one hid the full one; language buttons changed which buttons showed | Closed (T2 retest passed) | [PR 65](https://github.com/kahwaichew/jom/pull/65) |
| D9 | UAT-103 | Low | Photos fine but could be more attractive | Closed (T2 retest passed) | [PR 66](https://github.com/kahwaichew/jom/pull/66) |
| D10 | UAT-108 | Low | Suggestion: one or two sentences on a place's history or culture | Closed (T2 retest passed) | [PR 66](https://github.com/kahwaichew/jom/pull/66) |
| D11 | UAT-71, UAT-120 | High | iPhone Home Screen app: poll creator did not see friends' votes until refreshing | Closed (T3 retest passed) | [PR 67](https://github.com/kahwaichew/jom/pull/67) |
| D12 | UAT-72, UAT-121 | Low | Suggestion: Ask the group should offer "more time" and "move to another day" | Closed (T3 retest passed) | [PR 67](https://github.com/kahwaichew/jom/pull/67) |
| D13 | UAT-23 | Low | Had to open Google Maps for every stop to see what it looked like; wanted restaurant ratings and dish photos | Partly fixed: ratings and dish links done, spot photos deferred on cost (ADR 0022) | [PR 36](https://github.com/kahwaichew/jom/pull/36) |
| D14 | UAT-23 | Medium | Plan gave a taxi where a bus plus a short walk worked, with no way to see that option | Fixed, retest | [PR 36](https://github.com/kahwaichew/jom/pull/36) |
| D15 | UAT-10, UAT-27 | Medium | Tokyo plan is missing two dinners | Closed (T4 retest passed) | [PR 69](https://github.com/kahwaichew/jom/pull/69) |
| D16 | UAT-11, UAT-28 | Medium | Spots that take a full day or long hours need more detail | Closed (T4 retest passed) | [PR 69](https://github.com/kahwaichew/jom/pull/69) |
| D17 | UAT-20 | High | Booking.com link: destination filled with an unrelated listing name instead of the stay area (Shinjuku Station area), so no properties found | Closed (T4 retest passed) | [PR 70](https://github.com/kahwaichew/jom/pull/70), [PR 71](https://github.com/kahwaichew/jom/pull/71) |
| D18 | UAT-20 | High | Agoda link opens Agoda with no destination, dates or guests filled in | Fixed: Agoda now opens the right city with dates and guests, not the area (accepted); Agoda not separately checked | [PR 70](https://github.com/kahwaichew/jom/pull/70) |
| D19 | UAT-17 | Low | A traveller who already has her own plan wants suggestions or options to choose from, not one plan; she kept mostly to her own plan | Open, not planned yet (suggested for after launch) | |
| D20 | UAT-122 | Medium | After adding a booked hotel, the plan still asked "Booked your hotel?" and suggested where to stay; the "Your stay" card only opened Where to stay; no time to head out or be back | Closed (T4 retest passed) | [PR 72](https://github.com/kahwaichew/jom/pull/72) |

## What testers said
All four agreed to be quoted, anonymously here. Quotes are as relayed by the facilitator.
- T1 (rated 3): "Because I already have my plan, I need another suggestion or more options to choose from only."
- T2 (rated 4): "There are two dinner missing in the plan." Also "the new photos look more attractive now".
- T3 (rated 4): "The poll looks ok now. Move it to another day works."
- T4 (rated 4): "Some spots that take full day or long hours need to be details."
- "What would stop you using Jom?" themes: not asked yet.

## Decision
- Exit criteria met? No (see [README](README.md#7-exit-criteria-sign-off)). 9 of 65 must cases have 3 or more testers. No Critical or High defect is open. "Would follow plan" averages 4.0, which meets the target. No SUS scores yet.
- Next step: cover the must cases with fewer than 3 testers in pair and solo sessions, then send the SUS after a week of use.
