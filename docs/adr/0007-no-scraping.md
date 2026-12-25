# 0007. No scraping of RedNote or Instagram

Date: 2026-12-12 · Status: Accepted, amended by [0035](0035-open-the-pasted-link.md) (Jom may open the one link a traveller pastes)

## Context
Users save trip ideas on RedNote and Instagram. Both forbid automated collection, block it aggressively, and scrapers break every few weeks.

## Decision
Import from what the user gives Jom: screenshots (read with a vision call), a pasted link with its copied caption, or free text. Instagram posts are shown through oEmbed for attribution. Jom stores extracted facts (place, tip, link back), never the creator's photos or full captions. Extraction is cached by link hash so a popular post is read once.

## Consequences
One extra step for the user on iPhone until the native share sheet (phase 6). The import feature is the next PR.
