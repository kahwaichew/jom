# 0033. Plan covers come from Wikimedia, one per plan

Date: 2026-12-25 · Status: Accepted (replaces the city photos in ADR 0011)

## Context
Covers were one Google photo per city, with the credit Google requires printed on the image. Every plan for a city looked the same, and the credit looked like a watermark. The PDF guide already uses free Wikimedia photos of the plan's own sights (ADR 0030).

## Decision
- **A cover is a photo of one of the plan's sights**, found the same way as in the guide: the photo leading the sight's Wikipedia article, or, when there are fewer than three, photos taken there and named after it. Wide photos only.
- **Each plan ranks its photos in its own fixed order**, from its id. It keeps its cover between visits. When two plans on one page want the same photo, the second takes its next choice.
- **Credits are listed under "Photo credits"** at the end of the page, with links and licences. The licences allow this; Google's terms did not.
- **Pages never wait.** Cards show first and covers stream in. After 5 seconds, or once Wikimedia says it is busy, the rest get a drawn skyline, different for each plan. Answers are cached for a month.
- Jom no longer asks Google for city photos.

## Options rejected
- Storing the chosen cover in the database: steadier, but needs a migration and a backfill. Worth it if drawn covers turn out to be common.
- Hiding Google's credit: against its terms.

## Consequences
- Two plans share a cover only when their sights have fewer photos than there are plans.
- A plan can show a different photo on Explore than on its own page when another plan there wanted the same one.
- Browsers load the photos from Wikimedia, which sees the visitor's IP address. The privacy page says so.
- Wikimedia limits requests per server address. `WIKIMEDIA_ACCESS_TOKEN` raises the allowance.
