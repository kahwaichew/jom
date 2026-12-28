# 0032. Public plans: a cleaned copy, never the trip itself

Date: 2026-12-24 · Status: Accepted

## Context
Phase 5 of the roadmap: travellers share a plan publicly so others can follow it, like it and comment, and earn badges. Links should work for an influencer's followers who have no account. But a trip holds a lot that is private: dates (when a home is empty), booked hotels, flights, allergies, notes, the group, its chat and its bill.

## Decision
- **A separate copy.** Publishing writes a cleaned copy to `public_plans`. No policy on `trips` changes, so a mistake on the public side can't expose a trip. Later changes stay private until the owner updates the copy; the link, likes and comments are kept.
- **Built from a list of what may go in.** `toPublicPlan` names each field it copies, and the `PublicPlan` schema drops the rest. Left out: dates, who's travelling, booked stays and journeys to and from them, tickets, other bookings, allergies and diet, day and trip notes, and whether a place was saved. Two database checks also refuse a booked stay or a hotel check-in.
- **Tips are filtered, then shown to the owner.** Claude writes each stop's tip knowing the whole trip, so a tip can say "straight from the airport". A tip that mentions bookings, health, family, dates or a group member's name is dropped whole. No filter catches everything, so the share page shows an exact preview, made by the same code, and tips can be left out altogether. A title or introduction that looks personal asks once more.
- **Reading needs no account; everything else does.** `/p/<code>` is the one public page beside the landing and legal pages. Explore stays behind sign-in.
- **Use this plan** makes a private trip on the new dates. No AI runs, so it is free and uses no plan. The free length limit (8 days) isn't applied, because that limit is about AI cost. On other weekdays every stop says "check before you go".
- **Counters can't be written by users.** Triggers count likes, copies and comments, one like and one copy per account and never your own. Views are counted by the server once per browser session, are easy to run up, and so earn nothing.
- **Badges are worked out, not stored.** Travel badges and passport stamps come from finished trips, from what was planned; Jom doesn't track anyone. Creator badges come from likes and copies and show beside the author's name.
- **Reports go to Jom.** `plan_reports` is write-only for users, and each report also raises a Sentry event. `hidden` takes a plan down; its owner can't delete and republish it. Comments are limited to 20 an hour per account.

## Update, 2026-12-28: hotels and transport, if the owner ticks a box
Chew asked for a way to include them without giving away private details.
- **Off by default**, and plans already public don't change until the owner ticks it and updates.
- **Stays** show with the name the owner typed, on the map, with the travel times to and from them. The share page lists the names and says everyone will see them as typed. A first version let through only text it recognised as a hotel and held the rest back as a possible home; Chew removed it the same day, because it held back real homestays (民宿, Airbnb names).
- **Transport** shows route, day number and time of day for flights, trains, buses, ferries and hired cars. An end that looks like a home address is left out. Company, title and details are never read.
- Shared hotels are marked `hotel`, not `booked`, so the database checks above still refuse a raw booking and no migration is needed.
- Someone who copies the plan gets the hotel as a suggestion to book, and none of the transport.
- With the weekday and a flight's times, a reader might guess more about an upcoming trip, so the page suggests sharing after it.

## Options rejected
- A `public` flag on `trips` with a read policy: one forgotten field would leak everything.
- Asking Claude to rewrite tips for the public: costs an AI call per publish, and could still let something through.
- Hiding a plan automatically after a few reports: easy to abuse against a popular plan while there are few users.

## Consequences
- Some harmless tips are lost ("good for kids").
- Someone reviews reports by hand, with SQL from the README.
- Public pages show places found through Google. The open question in ADR 0020 about showing Google places on another map applies here too, and to more people.
