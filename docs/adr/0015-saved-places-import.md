# 0015. Saved places from posts, and Add place

Date: 2026-12-16 · Status: Accepted, import inputs replaced by [0035](0035-open-the-pasted-link.md)

## Context
Jom's promise is "save it on RedNote or Instagram, Jom plans it". ADR 0007 rules out scraping, so Jom only sees what the traveller gives it. Chew asked for link import plus a way to add a chosen place to a plan.

## Decision
- **Import** (Add tab): an optional link, the pasted caption or notes, and up to 4 screenshots. Claude Haiku 5.5 (`JOM_IMPORT_MODEL`) reads them with vision and lists the specific places with city, country and a short tip in its own words. The link is never opened; it is kept so the traveller can go back to the post.
- Each place is looked up on the country's map provider (Google, Amap, NAVER, or sample data) and only places found there are saved (ADR 0011). The rest are shown as "not found on the map".
- Extraction is cached by a hash of the cleaned link, caption and images (`sources` table), so the same post is read once for everyone.
- **Pricing (Chew, Dec 16):** imports are free, 20 a month, with no confirm sheet (about US$0.002 each). Counted in `saved_imports`, which also logs cost.
- **Saved tab:** places grouped by city, with the source and a delete button. Saved places in a trip's cities go into the planner as `savedPlaces`, which Claude must include.
- **Add place** (AI edit, 1 edit, confirm sheet as before): pick a saved place not yet in the plan, or search the day's city on the map (free search), for this day or "the day it fits best". Claude fits it in; it shows as "From your saves".

## Consequences
- New tables `saved_places` and `saved_imports` (migration 20261219, owner-only RLS, explicit grants). Chew runs it in the SQL Editor.
- Instagram oEmbed embeds need a Meta app token; for now the Saved tab links back to the post instead of embedding it.
- The code fallback planner adds every saved place to each city leg; only Claude's planner matches them to their city precisely.
