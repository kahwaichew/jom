# 0018. Fill the new-trip form from bookings

Date: 2026-12-19 · Status: Accepted

## Context
Typing a multi-city trip with hotels, flights and trains into the new-trip form (ADR 0013 form v2) is slow, and travellers usually already have it all in booking emails, PDFs and screenshots. Chew asked for an import that fills in everything: flights, hotels, multi-city legs and dates.

## Decision
- A "Have bookings? Let Jom fill this in" panel at the top of the new-trip form takes pasted text, screenshots (JPG, PNG, WebP, GIF), PDFs and text files (.txt, .eml, .ics, .md, .csv, .html; read in the browser and sent as text).
- Claude Haiku 5.5 (`JOM_IMPORT_MODEL`) reads them with structured output (`TripDetailsOutput`): cities in order with days, start and end dates, booked stays, tickets, travellers, and pace, focus, budget, diet and allergies only when stated. It is told to ignore booking numbers and passport details and to leave unclear fields empty.
- `toTripFill` (code) only checks formats and limits: valid dates and times, at most 5 cities, 10 stays and 10 tickets, days per city filled from the dates when missing, and notes for past dates, trips over the account's day limit and missing stay or ticket dates.
- Nothing is saved: the values go into the form for the traveller to check, then they generate as usual (with the usual confirm sheet).
- **Pricing:** free, no confirm sheet, sharing the 20 a month import allowance with saved-place imports (ADR 0015, Chew Dec 16). Logged in `saved_imports` with a `trip:` hash prefix; no migration.
- Screenshots are shrunk in the browser to 1568 px JPEG (the size Claude reads anyway) and the server action body limit is 4 MB, under Vercel's 4.5 MB cap. The saved-place import uses the same shrinking.

## Consequences
- City names come from Claude rather than Google's city search, so a city is taken as written; coverage checks still run before planning.
- Outbound flights may depart the day before the trip starts, so the ticket "Departs" field now allows the day before the first day.

## Update, 2026-12-28: the schema moved into the prompt
The day-by-day outline (ADR 0023) made `TripDetailsOutput` the largest schema in the app, and the API now answers every import with a 400, "The compiled grammar is too large". The API publishes no size limit, so trimming fields would be a guess that the next field could break again. The schema now goes in the prompt, code checks the answer, and a wrong shape is sent back to Claude once. The other Claude calls keep structured output; their schemas are smaller.
