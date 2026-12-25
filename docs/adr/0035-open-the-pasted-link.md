# 0035. Jom opens the one link a traveller pastes

Date: 2026-12-25 · Status: Accepted, RedNote links now open in a browser ([0036](0036-cloud-browser-for-rednote.md)) · Amends [0007](0007-no-scraping.md) and [0015](0015-saved-places-import.md)

## Context
Jom never opened links, so travellers had to copy a post's caption by hand. Chew found that troublesome, and showed a RedNote post opening without a sign-in, with its full caption on the page. RedNote's rules tell automated tools not to read these pages, so it may block Jom or complain. Chew was told this and chose to go ahead, for all accounts.

## Decision
- The Add tab takes a link, screenshots, or both. The caption and city boxes are gone.
- Jom opens only the link pasted, once, when the traveller presses Find places. It is a plain page load that names itself as Jom: no sign-in, no retries, no posing as a browser, no working around a block. If it can't read the post, it asks for screenshots and uses no import.
- Only RedNote and Instagram addresses are opened, and every redirect is checked against the same list. Travellers type these addresses, so the list also keeps Jom's server away from private or unrelated ones. Page loads are limited to 10 seconds and 4 MB.
- The caption is read by Claude and dropped. Jom still keeps only place names, a short tip in its own words, and the link.
- A place whose city the post doesn't say is not guessed. The traveller ticks the places and chooses the city; this isn't another import.
- Readings are shared by link as before, but only when the link was read and named places.

## Consequences
- Words on a post's pictures still need screenshots.
- First live try (25 Dec, one load of Chew's RedNote link from a cloud machine): RedNote answered with its sign-in page, not the caption, so the traveller would be asked for screenshots. Jom's own server and Instagram are not tried yet. The log line `link-opened` gives the reason each time.
- If Jom's server gets the same, the next option is a browser on a server. Cloudflare's free plan has 10 browser minutes a day; paid is US$0.09 an hour beyond 10 hours a month, plus its base plan. Chew decides first.
- Places waiting for a city live on the page only; leaving it drops them.
