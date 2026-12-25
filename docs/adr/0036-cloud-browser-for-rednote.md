# 0036. RedNote links open in a cloud browser

Date: 2026-12-25 · Status: Accepted, Instagram added by [0037](0037-read-the-posts-pictures.md) · Extends [0035](0035-open-the-pasted-link.md)

## Context
A plain page load that says it is Jom got RedNote's sign-in page from a cloud machine, and jom.global couldn't open the link either. The same link in an ordinary headless browser, not signed in, showed the post with its full caption. Chew chose to use a cloud browser, on Cloudflare's free plan.

## Decision
- RedNote links open in Cloudflare Browser Run (one HTTP call that returns the page), when `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_BROWSER_TOKEN` are set. Without them nothing changes. Instagram keeps the plain page load.
- Everything in 0035 still holds: only the pasted link, only listed sites, no sign-in, no getting around a block. Cloudflare marks these requests as its browser's, and Jom doesn't change the user agent or add cookies. If RedNote refuses, Jom asks for screenshots and doesn't try again.
- Only the page itself loads, without scripts or pictures: the caption is already in it. This took about a second in a local test.
- Claude reads the caption afterwards, as before. Letting Claude steer the browser would cost more and add nothing for one page.

## Consequences
- Free: 10 browser minutes a day and one page every 10 seconds, shared by everyone. Jom waits once for the 10 seconds; when the day's minutes run out it says so and asks for screenshots. The Workers Free plan refuses rather than charges. A paid plan is Chew's decision.
- Works on jom.global (Chew, 25 Dec). `link-opened` in the log gives the reason when a link fails.
- Cloudflare sees the pasted link, so the privacy policy names it.
