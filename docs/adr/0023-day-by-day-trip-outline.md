# 0023. Day-by-day trip outline instead of days per city

Date: 2026-12-21 · Status: Accepted

## Context
A tester pasted her whole rough plan into the trip-form import (ADR 0018). The form only knew "N days in each city", so anything without a field was dropped before Claude planned:
- her car rental (no field for it),
- three self-drive days from a Bolzano hotel to the Dolomites (a city leg means "spend these days in this city", so Claude planned spots near Bolzano),
- travel days, cities passed through, and coming back to a city were hard to express and confusing.
Her import's "unclear" notes were also shown in red with alert icons, which read as errors.

Chew approved a redesign (proposal doc and wireframes, Dec 21): two ways in (paste a plan, or start from scratch) that end on one day-by-day outline.

## Decision
- `TripPreferences.itinerary`: one `TripDay` per trip day: where the traveller sleeps (`sleepIn`, or null for "Jom decides"), the day type (`explore`, `day_trip`, `travel`, `auto`), `goingTo`, `passingThrough`, `getAround` (`car`, `transit`, `walk`, `taxi`, `any`) and a note. Empty for older trips.
- City legs stay, derived from the outline by `legsFromItinerary` (runs of the same sleep-in city), so coverage checks, city pools and AI edits work unchanged.
- `otherBookings`: car rentals, tours or tickets, restaurant tables and anything else, beside the existing stays and tickets.
- `travellerNotes`: the traveller's own plan and wishes (from the import or typed). The planner follows it and fills only the gaps.
- The import reader (Haiku 5.5) returns days, other bookings, plan notes, at most 3 questions with one-tap answers, and assumptions, instead of "unclear" notes. Answers are added to the traveller's notes.
- The planner gets each day's outline as `days[].plan` (only what the traveller set) and new rules: day trips are planned at `goingTo` and return to the base; car days use the new `drive` travel mode.
- `search_places` accepts an area a day goes to (the Dolomites), found on the map and searched around it.
- The checker adds one hint, not a block (ADR 0021 rule): a car day that plans taxis or transit.
- Preferences are stored as JSON, so no migration.

## Consequences
- Plans follow what the traveller already decided; Claude decides only what is left open.
- A trip that comes back to a city has two legs for it; more than 5 legs falls back to the city list.
- The new-trip screens are a flow (PR 2 of the redesign): start choice ("I have a plan or bookings" or "Start from scratch"), the paste box, three quick questions, the day-by-day outline with a day editor sheet, then bookings (any kind), notes, travellers and style, then Generate. The outline is the source of truth; city legs are derived from it.
- From scratch, the places are shared out over the days in the order given, all "Jom decides" apart from where the traveller sleeps, and every day can be changed before generating.
- Planner input grows a little (about US$0.005 per plan).
