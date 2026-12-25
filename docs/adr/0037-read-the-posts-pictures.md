# 0037. Jom always reads a post's pictures

Date: 2026-12-25 · Status: Accepted · Extends [0036](0036-cloud-browser-for-rednote.md)

## Context
Many posts write their spots on the pictures, and a caption can name some spots and leave out the rest. From a link, Jom read the caption alone. Chew asked for the pictures to be read every time, on RedNote and Instagram, and for videos to wait.

## Decision
- Claude reads the caption and all the post's pictures together, in one go. Chew chose always, over only when the caption names no spots: it is simpler and misses less, for a fraction of a cent.
- The opened page lists the picture addresses. Jom loads them straight from RedNote's and Instagram's picture servers (a fixed list, https, no redirects, 3 MB each, 22 MB and 15 seconds in all), naming itself as Jom. This uses no browser minutes.
- It is all or nothing: if one picture is missing, none are used, and the traveller is told and asked for screenshots.
- Instagram links now open in the cloud browser too. A public post opened there without signing in, with its caption and picture list, while a plain page load was sent to the sign-in page in the same test (though it had worked on jom.global). When the browser's minutes run out, Instagram falls back to the plain page load.
- Claude reads words the author added, not shop signs that happen to be in a photo.
- Pictures are read once and never stored. It is still one import.
- Videos are not read. Jom says so and asks for screenshots of places in them. Covers of clips among pictures are read. Readings with something unseen aren't shared with others.

## Consequences
- Cost: about US$0.002 for an 8-picture post by our estimate (roughly 2,000 tokens a picture on Haiku 5.5), up to about US$0.005 for 20. `saved_imports.usage` has the real figure.
- Instagram links now share the 10 browser minutes a day with RedNote.
- Instagram can change its page or ask for sign-in at any time. Then Jom asks for screenshots.
