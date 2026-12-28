# UAT test cases

Each case is a goal for the tester, the acceptance criteria that decide Pass or Fail, and its priority (**must** cases gate launch). Testers get only the goal; the criteria are for the person recording results. IDs never change: retired cases are struck through, not renumbered.

## Sign-in and setup
| ID | Goal given to the tester | Acceptance criteria | Priority |
|---|---|---|---|
| UAT-01 | Sign in to Jom with your Google account. | Lands on Trips within 10 s; no error; the email shown on Me is theirs. | must |
| UAT-02 | Sign in with an email link instead. | Branded email arrives within 2 min (check spam); the link signs them in on the same phone. | must |
| UAT-03 | Add Jom to your home screen and open it from there. | Opens full screen with the lime splash; the tester can find the install steps without help. | should |

## New trip (two ways in, day-by-day outline)
| ID | Goal given to the tester | Acceptance criteria | Priority |
|---|---|---|---|
| UAT-05 | Choose "I have a plan or bookings" and paste your own rough itinerary (any language; a timetable with a date line and times under it works too), booking emails, screenshots or a PDF ticket. | The outline fills one row per date with where you sleep, where you go and how you get around; flights, trains, hotels and car rentals appear as bookings. Anything unclear is a calm question on the outline with one-tap answers, not a red error. Nothing is saved until Generate. | must |
| UAT-06 | Choose "Start from scratch": where, when, who. Then tap two days in the outline and change them (day type, sleep in, going to, passing through, getting around, a note). | The outline has one row per date; each change sticks; the city search finds the city in any covered country. | must |
| UAT-07 | Plan a trip whose outline has a car rental and a day trip out of the base city. | The plan drives on the car days, goes to the day-trip place on its day, and keeps the rental's pick-up and drop-off times. Nothing from the pasted plan or notes is dropped. | must |
| UAT-08 | (Free account) Ask for a trip longer than 8 days. | The 8-day limit is explained before Generate charges anything. | should |
| UAT-09 | Paste or attach something that isn't a plan or booking (a random photo). | A clear message; the outline is unchanged. | should |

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
| UAT-27 | Plan 7 days or more in one city and look for dinner on every day. | Every day has a dinner, or its notes say why not (for example an evening flight). Nothing Jom left out goes unmentioned on its day. | must |
| UAT-28 | Plan a trip with a theme park or another full-day place, then open that day. | The stop lists timed steps inside it: what to start with, highlights and where to eat. The same steps are in the PDF guide. | must |
| UAT-29 | Paste a plan that holds only flights, trains, hotels and a few meals, then generate. | Every pasted booking and meal keeps its time, and the hours between them have places to see. A day with 3 free hours or more says why in its notes. | must |
| UAT-34 | Add a booked hotel that has many branches in mainland China, with the branch in brackets. | The pin is at that branch. If the map doesn't have it, there is no pin and the day's notes say so. | must |
| UAT-35 | Plan a trip in mainland China in a town by a lake or mountain (for example Dali), then open Directions on three taxi legs. | The minutes shown are close to the map app's, give or take traffic. Every full day has at least one real sight, not only meals. | must |
| UAT-36 | Plan with "no-beef" on, in a city with many restaurants. | Meals are at popular places on the route, not at a far or unknown "no beef" or halal one. The dishes shown have no beef, and no note calls a place safe without a reason. | must |
| UAT-18 | (Coordinator, during the round) Check the Inngest run and `agent-done` log for each plan. | At least 90% of plans stop as `accepted`; no plan costs more than US$0.30; no plan fails without a refund. | must |
| UAT-19 | (Coordinator) With `JOM_TRIP_AGENT=0` on a preview, plan the same trip as UAT-10. | Both plans arrive; note which one the tester prefers and why. Record the cost of each. This compares the agent with the one-call planner. | should |
| UAT-24 | Start a plan, close Jom straight away, and come back in 5 minutes. | The loader said closing is fine; the plan is ready in Your trips. | must |
| UAT-25 | Watch a plan being made. | The steps tick off in order with the time so far. No plan is still loading after 15 min: it is ready, or it says it stopped, the plan is given back, and Try again works without filling the form in again. | must |

## Plan screens and booking
| ID | Goal given to the tester | Acceptance criteria | Priority |
|---|---|---|---|
| UAT-20 | Find where to stay for your trip and open a booking link. | The stay card names an area and why; Booking.com opens hotels around that area or station, not the city centre, and Agoda opens the right city, both with the trip's dates, guests and about one room per two adults. In a trip with several cities, each card opens its own city. | must |
| UAT-122 | Add the hotel you booked for some or all nights, then go through the days. | On days whose night is booked, "Booked your hotel?" and the stay card are gone; they stay on days whose night isn't. Those days say when to head out and when you're back at the hotel, and the times fit the first and last stops. | must |
| UAT-21 | See today's stops on the map and open one in your maps app. | The map shows the day's stops in order; the stop opens in Google Maps, Amap or NAVER, as fits the country. | should |
| UAT-22 | Turn on airplane mode and open your plan. | The opened plan shows offline with an offline pill; plans never opened show the offline page. | should |
| UAT-23 | Look at a meal stop and a leg where the plan takes a taxi. | Places to eat show rating, reviews and price (other stops don't); a meal names up to 3 dishes, each opening an image search. A taxi leg offers public transport plus walking when the city's transport isn't poor; a ride under 30 min of walking offers walking. The plan's own mode is never repeated. | should |
| UAT-26 | Delete a trip from the ⋯ menu on its card in Your trips. | It asks first; the trip disappears; the plan is not given back. | should |

## Groups and invites
| ID | Goal given to the tester | Acceptance criteria | Priority |
|---|---|---|---|
| UAT-59 | (Friend, iPhone with Jom on the home screen) Open the invite link from WhatsApp, then follow what it says. | The Safari page offers Copy invite. In the home-screen app, Your trips > Join a trip reads the copied link and joins without signing in again. On Android the link opens in the Jom window. | must |
| UAT-60 | (Owner) Invite a friend to your trip and send them the link. | Invite friends gives a link with Copy and Share; it says how long it works and the 8-person limit. | must |
| UAT-61 | (Friend, signed out) Open the invite link. | Sign-in says you were invited; after sign-in you land on the trip preview with the owner's name and dates, then Join opens the plan. | must |
| UAT-62 | (Friend) Look around the trip you joined. | Plan, Map and Where to stay open; no Ask Jom, stop menu or Undo; the page says only the owner can change the plan; the trip is in your trips list as "Owner's trip". | must |
| UAT-63 | (Owner) Make a new link, then the friend tries the old one. | The old link says it doesn't work; the new one works. | should |
| UAT-64 | (Owner) Remove a member; (another member) Leave the trip. | Each asks first; afterwards the trip disappears from their list and opening its address shows "not found". | must |
| UAT-65 | Change your name in Me > Account settings, then look at the trip group. | Trip mates see the new name; nobody sees anyone's email. | should |
| UAT-66 | (Two people on two phones) Open the trip's Chat and talk. | Messages appear on the other phone within a few seconds without refreshing; joined/left lines appear when people join or leave. | must |
| UAT-67 | Share a place from the plan or your saves into the chat. | It shows as a place card that opens in the right maps app. | must |
| UAT-68 | (Owner) Tap Add to plan on a shared place that isn't in the plan. | The cost sheet shows 1 AI edit first; after confirming, the Plan tab shows the edit preview. Members never see Add to plan. | should |
| UAT-69 | Leave the chat closed while a friend posts, then open Trips. | The trip shows "N new in chat" and the Chat tab has a dot; opening Chat clears both. | should |
| UAT-70 | Delete one of your own messages. | Everyone sees "Message deleted"; you can't delete other people's messages. | should |
| UAT-71 | Start a poll with two typed options and one place; everyone votes. | Votes show on every phone within a few seconds; you can change your vote; with one choice, picking a second option moves your vote. | must |
| UAT-72 | (Member) On a plan stop, tap ⋯ then Ask the group. | A "Keep X on Day N?" poll with Keep / Swap / Drop opens in the chat, free. | must |
| UAT-73 | (Owner) Close a stop poll where Drop won, then apply it. | The button names the stop and day; the cost sheet shows 1 AI edit; the Plan tab shows the preview without that stop. Members never see the button. | must |
| UAT-74 | Close a poll that ended in a tie. | It says it's a tie and offers no button. | should |
| UAT-120 | On iPhone from the Home Screen, start a poll, switch to another app for a minute, come back, and have a friend vote. | Their vote shows within a few seconds, with no refresh. | must |
| UAT-121 | As a member, Ask the group about a stop. As the owner, close it with "Move it to another day" winning. | The poll offers keep, more time, move, swap and drop. Applying a move asks which day before the cost sheet can be confirmed. | should |
| UAT-75 | Turn on notifications in Me > Notifications, then have someone @mention you in a group trip's chat. | Your phone asks once for permission; the notification arrives within a minute. On iPhone, that page asks you to add Jom to the Home Screen first. | must |
| UAT-76 | Ask a friend to start a poll in your group trip while Jom is closed. | You get "New poll" with their question; tapping it opens that trip's chat. | must |
| UAT-77 | Have a friend write "@YourName" in the trip chat. Type "@" yourself too. | Only you get "mentioned you"; typing "@" suggests the trip's names. | should |
| UAT-78 | Turn notifications off in Me > Notifications, then have a friend start a poll. | Nothing arrives on that device. | should |
| UAT-79 | In a trip with someone who signed in with Google and someone who used an email link, look at Trips, the trip group and Chat. | The Google person shows their Google picture, the other a letter. A public plan's comments show letters only. | should |

## Split bill (Budget tab, ADR 0028)

| ID | Steps | Expected | Priority |
|---|---|---|---|
| UAT-80 | In a group trip, open Budget and add a dinner you paid, split equally. | The total goes up; friends see it within a few seconds and see what they owe you. | must |
| UAT-81 | Add an expense split by exact amounts that don't add up yet. | It says how much is left to split, and Save stays off until it adds up. | must |
| UAT-82 | Add an expense in another currency. | Today's rate fills in and can be changed; the list shows both amounts. | must |
| UAT-83 | Once everyone is ready, tap Settled on what you owe, then Mark as settled. | You're all settled up on every phone. The trip total doesn't change. If the other person marks it too, it isn't counted twice. | must |
| UAT-84 | (Member) Open an expense someone else added. | You can see the split but not change or delete it. The owner can. | must |
| UAT-85 | Add someone who doesn't use Jom, then split an expense with them. | They appear in the split and in who owes whom. You can't remove them while they're on an expense. | should |
| UAT-86 | (Owner) Change the currency under People and currency, before and after recording a payment. | Before: everything converts. After: the currency is fixed. | should |
| UAT-87 | Have a member with expenses leave the trip. | Their expenses stay, marked "(left)", and balances don't change. | should |
| UAT-88 | Turn on airplane mode, open Budget on a trip you've opened before, then try to add an expense. | The bill still shows. Saving says you seem to be offline and nothing was saved. | should |
| UAT-89 | Add an expense someone else paid, split by percentage, leaving one person out. | "Paid by" and "split" read as one line. Save stays off until the percentages make 100%. | must |
| UAT-90 | Each member taps I'm ready after adding what they paid. On a phone, tap "Ready to settle?" to see who is still adding. | Before the last one: only "So far you owe". After: the final amounts, with as few payments as possible. | must |
| UAT-91 | After tapping ready, add one more expense. | Your ready is taken back, and the final amounts wait for you again. | must |
| UAT-92 | (Owner) Mark a member ready who has stopped answering. | They show as ready. Other members can't do this for them. | should |
| UAT-93 | (Test account) Scan a real restaurant receipt and tick who had what. | It asks where you're travelling from only when the trip has no flight. The cost (1 AI edit) shows first. Items, service and total match the paper, or it says they don't. Each share is right. | must |
| UAT-94 | (Test account) Scan a photo that isn't a receipt. | It says nothing could be read, and the AI edit is given back. | should |
| UAT-95 | (Free account) Open Add expense. | Scan a receipt is locked and says it's coming with Jom Plus. | should |

## PDF travel guide (Guide tab, ADR 0030)

| ID | Steps | Expected | Priority |
|---|---|---|---|
| UAT-100 | (Owner) Open Guide, choose Full, pick a language, tap Write my full guide. Try one trip with your flight in it and one without. | The cost (1 AI edit) shows first. When the writing finishes, the PDF is made and shown without another tap: one long page: cover, what to prepare, each day's timetable, every place with an introduction. | must |
| UAT-101 | Read the guide against the plan. | Same places, times, tickets and hotel as the plan. Nothing invented. What it says about places and entry rules is right. | must |
| UAT-108 | Write a full guide for a trip with temples, old streets or museums. | Places with an interesting history or culture have a short "The story" line that is true and doesn't repeat the introduction. Malls and viewpoints mostly have none. | must |
| UAT-102 | Write the guide in 简体中文. | Everything around the original place names is natural Chinese, and no line starts with a comma or full stop. | must |
| UAT-103 | Look at the photos. | Each shows the place or dish it sits under. Places with no free photo have none. The cover is an attractive wide view. Credits are at the end. | must |
| UAT-104 | On a phone, tap Share or save to phone. | The PDF opens in WhatsApp or WeChat, or saves to Files, and the links on place names open the map. | must |
| UAT-105 | Change a stop with an AI edit, then open Guide. | It says the plan changed. A PDF made now already has the new stop, with the plan's own note. | should |
| UAT-106 | (Member) Open Guide in a trip you joined. | You can make and download the PDF, but not write the guide. | should |
| UAT-107 | In Guide, make the Basic guide, then a Full guide. Switch between Basic, Full and the languages, then open Budget and come back. | Basic is free, in English, with the plan's own notes. Each guide made still shows its own preview and Download every time. | must |

## Public plans (Explore, ADR 0032)

| ID | Steps | Expected | Priority |
|---|---|---|---|
| UAT-110 | (Owner) On a trip with a booked hotel and a flight, tap Share publicly and read the preview, first with "Include my hotels and transport" unticked, then ticked. | Unticked (the default): no dates, hotel, flight, allergies, group names or day notes anywhere, and no tip mentions them. Ticked: the hotel's name and the flight's route and times of day also show. Still no dates, prices, booking codes, traveller names or home addresses. | must |
| UAT-123 | (Owner) Add a booked stay that is a home, such as "Mum's flat, 12 Smith Street", and tick the box. | The home isn't in the preview. The page says it is kept private. | must |
| UAT-124 | (Owner) Open Share publicly on a plan published before, tick the box, look at the public page, then tap Update public plan. | The public page changes only after the update. Its link, likes and comments stay. | should |
| UAT-111 | Publish, then open the link in a private window, signed out. | The same plan as the preview, day by day with its map. The trip itself stays private. | must |
| UAT-112 | Signed out, tap the heart. | Jom asks you to sign in, then brings you back to the plan. | must |
| UAT-113 | With another account, tap Use this plan and pick dates. | You get your own trip on those dates, no AI plan is used, and stops say "check before you go" when the weekdays differ. | must |
| UAT-114 | Change the trip after publishing, then open Share publicly. | The public page still shows the old plan until you tap Update public plan. Likes and comments stay. | must |
| UAT-115 | Search Explore by city, then filter by length and interest. | Only matching plans show. Back returns to the last search. | should |
| UAT-116 | Comment on someone's plan, then delete it. Report a plan. | The comment shows your Jom name. Only you or the plan's owner can delete it. The report says thank you. | should |
| UAT-117 | Tap Stop sharing. | The link stops working and the plan leaves Explore. The trip and other people's copies stay. | must |
| UAT-118 | Open Me after a planned trip is over. | A stamp for each country, and badge progress that matches the plan. | should |
| UAT-119 | Look at Explore and Trips with two or more plans for the same city. | Each has its own cover, a photo of one of its sights or a drawn skyline, with nothing printed on it. Photo credits are at the end of the page. | should |

## AI edits
| ID | Goal given to the tester | Acceptance criteria | Priority |
|---|---|---|---|
| UAT-30 | Ask Jom to make day 2 more relaxed. | The confirm sheet shows the cost (1 AI edit) first; the preview shows what changes and why; Apply saves it; the edit count goes down by 1. | must |
| UAT-31 | Replace one stop you don't like, then undo it. | Replace shows a preview; after Apply, Undo brings the old plan back for free. | must |
| UAT-32 | Add a place you saved to the plan. | It lands on a sensible day near related stops, and costs 1 AI edit. | should |

## Import, limits and account
| ID | Goal given to the tester | Acceptance criteria | Priority |
|---|---|---|---|
| UAT-40 | Save places from a RedNote or Instagram post: paste its link. Then try one with screenshots only ("Use this when you lost the link"). | The places found are real and in the right city; they appear in Saved. The caption and the pictures are both read, so spots shown only on the pictures are found from the link alone. Places whose city the post doesn't say appear under "Which city are these in?" to tick and choose a city before saving. A post with a video says some places may be missed and suggests screenshots. A link Jom can't open asks for a screenshot and uses no import. There is no caption or city box and no confirm sheet (imports are free). | must |
| UAT-41 | (Coordinator) Use a free account at its plan limit and try to plan. | The limit is explained before anything is charged; no plan is reserved. | must |
| UAT-42 | (Coordinator) Make a plan fail (for example a city the map can't find). | The trip shows a clear error and the plan credit is refunded. | must |
| UAT-43 | Send feedback from Me > Support, then delete your test account from Me > Account. | Feedback is stored and thanked; delete asks to type DELETE, then signs out and removes the account and its trips. | should |
| UAT-44 | Open Me on a phone and on a computer, then each section. | Me shows Account, Add to home screen (hidden once installed), countries visited and badges, Privacy and legal, Support and Sign out, with no long descriptions on phones. Account, Notifications, Privacy and Subscription open as their own pages with a way back. | should |
| UAT-45 | Open jom.global signed out on a phone and on a computer. | Phones show a short sign-in page with no feature list; computers show the three features. Privacy and terms open without signing in. | should |
