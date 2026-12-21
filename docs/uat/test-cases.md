# UAT test cases

Each case is a goal for the tester, the acceptance criteria that decide Pass or Fail, and its priority (**must** cases gate launch). Testers get only the goal; the criteria are for the person recording results. IDs never change: retired cases are struck through, not renumbered.

## Sign-in and setup
| ID | Goal given to the tester | Acceptance criteria | Priority |
|---|---|---|---|
| UAT-01 | Sign in to Jom with your Google account. | Lands on Trips within 10 s; no error; the email shown on Me is theirs. | must |
| UAT-02 | Sign in with an email link instead. | Branded email arrives within 2 min (check spam); the link signs them in on the same phone. | must |
| UAT-03 | Add Jom to your home screen and open it from there. | Opens full screen with the lime splash; the tester can find the install steps without help. | should |

## New trip, day by day (ADR 0023)
| ID | Goal given to the tester | Acceptance criteria | Priority |
|---|---|---|---|
| UAT-50 | Paste your own rough trip plan (or [fixtures/bolzano-plan.txt](fixtures/bolzano-plan.txt)) and lay out your days. | Every day appears once, in order, with the right type: the Dolomites days are Day trips from Bolzano, 9 and 13 Mar are Travel days (Verona and Sirmione as passing through). The car rental is listed under bookings with its pick-up and drop-off. Nothing the tester wrote is missing from the outline, bookings or notes. | must |
| UAT-51 | Read what Jom asks or assumed after the import. | At most 3 questions, each answered in one tap; nothing is red unless it blocks generating. The tester does not describe anything as an error. | must |
| UAT-52 | Generate the plan from UAT-50. | Day trips are planned at the place named (Dolomites stops, not Bolzano city), with the night back at the hotel. Car days travel by car. Travel days pass through the named cities. | must |
| UAT-53 | Start from scratch: 2 cities, 5 days, then change one day to a day trip. | Done in under 2 minutes without help; the plan follows the changed day. | must |
| UAT-54 | Change a day after the import: its type, where you sleep, and how you get around. | The tester finds the day editor without help; the outline shows the change at once. | should |

## Planning (the planning agent, ADR 0021)
| ID | Goal given to the tester | Acceptance criteria | Priority |
|---|---|---|---|
| UAT-10 | Plan 3 days in a city you know well, normal pace, mid budget. | The plan arrives within 3 min. Every day has stops with times and travel; the tester judges at least 80% of the stops sensible. Nothing is planned on a day it is closed. | must |
| UAT-11 | Plan 4 days somewhere with a full-day attraction (for example Ba Na Hills from Da Nang). | The full-day place gets its own day with realistic hours (not 1 h); meals that day are there or nearby. | must |
| UAT-12 | Plan a trip for you with elders or an infant, relaxed pace. | Fewer stops per day (about 3), short walks or taxis, days end by about 20:00 with an infant. | must |
| UAT-13 | Plan with a dietary need or allergy (halal, vegetarian, peanuts). | Meals suit it, or the day's notes warn about a risk at a named stop. No unsuitable meal without a warning. | must |
| UAT-14 | Plan a low-budget trip in a city with good metro, then in one without. | Good metro: mostly transit and walking. Poor public transport: taxi or ride-hailing, even on a low budget. No $$$$ restaurants on a low budget. | must |
| UAT-15 | Plan a multi-city trip with a train ticket between the cities and a booked hotel. | Nothing is planned during the train or in the 30 min before it; the hotel appears as check-in and check-out stops on the right days; each city's days stay in that city. | must |
| UAT-16 | Plan a trip that includes 2 places you saved first. | Both saved places are in the plan, marked as saved. | must |
| UAT-17 | Read the plan and decide if you'd follow it. | The tester rates "I would follow this plan" 4 or 5 out of 5. Record why if lower. | must |
| UAT-18 | (Coordinator, during the round) Check the Inngest run and `agent-done` log for each plan. | At least 90% of plans stop as `accepted`; no plan costs more than US$0.30; no plan fails without a refund. | must |
| UAT-19 | (Coordinator) With `JOM_TRIP_AGENT=0` on a preview, plan the same trip as UAT-10. | Both plans arrive; note which one the tester prefers and why. Record the cost of each. This compares the agent with the one-call planner. | should |

## Plan screens and booking
| ID | Goal given to the tester | Acceptance criteria | Priority |
|---|---|---|---|
| UAT-20 | Find where to stay for your trip and open a booking link. | The stay card names an area and why; the link opens the partner with the right city and dates. | must |
| UAT-21 | See today's stops on the map and open one in your maps app. | The map shows the day's stops in order; the stop opens in Google Maps, Amap or NAVER, as fits the country. | should |
| UAT-22 | Turn on airplane mode and open your plan. | The opened plan shows offline with an offline pill; plans never opened show the offline page. | should |

## AI edits
| ID | Goal given to the tester | Acceptance criteria | Priority |
|---|---|---|---|
| UAT-30 | Ask Jom to make day 2 more relaxed. | The confirm sheet shows the cost (1 AI edit) first; the preview shows what changes and why; Apply saves it; the edit count goes down by 1. | must |
| UAT-31 | Replace one stop you don't like, then undo it. | Replace shows a preview; after Apply, Undo brings the old plan back for free. | must |
| UAT-32 | Add a place you saved to the plan. | It lands on a sensible day near related stops, and costs 1 AI edit. | should |

## Import, limits and account
| ID | Goal given to the tester | Acceptance criteria | Priority |
|---|---|---|---|
| UAT-40 | Save places from a RedNote or Instagram post (paste the caption or a screenshot). | The places found are real and in the right city; they appear in Saved. No confirm sheet (imports are free). | must |
| UAT-41 | (Coordinator) Use a free account at its plan limit and try to plan. | The limit is explained before anything is charged; no plan is reserved. | must |
| UAT-42 | (Coordinator) Make a plan fail (for example a city the map can't find). | The trip shows a clear error and the plan credit is refunded. | must |
| UAT-43 | Send feedback, then delete your test account. | Feedback is stored; delete asks to type DELETE, then signs out and removes the account and its trips. | should |
