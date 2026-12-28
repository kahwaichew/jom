# 0039. No hours left empty without a reason, and real name search in mainland China

Date: 2026-12-28 · Status: Accepted (builds on 0005, 0021 and 0038)

## Context
A pasted 8-day Yunnan timetable held flights, trains, hotels and a few meals. The plan came back with only those: one day had nothing between lunch and dinner, and three days were empty. A booked hotel, one of many branches of a chain, was pinned at another branch.

Reading the code showed these gaps. Which of them did the most damage on that trip is not known: there is no Amap key outside production.

- The checker had no finding for a day with nothing on it.
- The Amap adapter could not look up a place by name, so in mainland China every place Claude named itself was dropped, and the AI list of famous spots was skipped.
- Amap searches in Chinese. Jom sent English city names and English search words.
- Hotels were placed by Amap's address geocoder, across the whole country, which knows streets and not branches.

## Decision
- **Checker:** 3 hours or more (4 on a relaxed trip) with nothing planned between 09:00 and 18:00 must be resolved. Time on a booked ticket, before arriving on the first day and after leaving on the last does not count. A reason in the new `freeTime` field passes, and shows in the day's notes. Claude decides what fills the time.
- **Skill:** a pasted plan is often only the fixed points. Keep them, and plan real places around them.
- **Chinese names:** English city names, place names and searches become Chinese through a small Claude Haiku call before Amap is asked. Answers are remembered per server process. If the call fails, the original text is used.
- **Amap name lookup** (`findPlace`, `findStay`): the city's code limits the search, then the whole country within 200 km. The branch in brackets counts: another branch is never a match.
- **No pin rather than a wrong pin.** A booked hotel the map can't find keeps its check-in time in the day's notes.
- **Amap requests are spaced out** and tried again when Amap says it is busy.
- **The reader** copies hotel and restaurant names exactly as written.
- Places within 300 m of each other are walked, whatever transport the plan says.

## Limits
- Not run against real Amap or real Claude yet. Tests use made-up Amap answers in the documented shape.
- Opening hours are still unknown in mainland China.
- Request spacing is per server process, so two plans at once can still meet Amap's limit and wait.
- Plans made before this change stay as they are.

## Cost (estimate, not measured)
Well under US$0.01 per plan for the Chinese names, and about US$0.03 more when a fix turn is needed. The US$0.25 cap on the planner is unchanged. China trips make more Amap requests.
