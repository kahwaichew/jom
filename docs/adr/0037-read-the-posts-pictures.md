# 0037. Jom reads a RedNote post's pictures when its caption isn't enough

Date: 2026-12-25 · Status: Accepted · Extends [0036](0036-cloud-browser-for-rednote.md)

## Context
Many RedNote posts write their spots on the pictures, and the caption only says "see the pictures". From a link, Jom read the caption alone. Chew asked for the pictures to be read too, and for videos to wait.

## Decision
- Claude reads the caption first. Only when it names no place, or Claude says the post promises places the caption doesn't name, are the pictures loaded and everything read once more together. A post with no caption goes straight to its pictures.
- The opened page lists the picture addresses. Jom loads them straight from RedNote's picture servers (`rednotecdn.com`, `xhscdn.com` only, https, no redirects, 3 MB each, 15 seconds in all), naming itself as Jom. This uses no extra browser minutes.
- It is all or nothing: if one picture is missing, none are used, and the traveller is told and asked for screenshots.
- Claude reads words the author added, not shop signs that happen to be in a photo.
- Pictures are read once and never stored. It is still one import.
- Videos are not read. Jom reads the caption and says that places in the video need screenshots. Readings with something unseen aren't shared with others.

## Consequences
- Cost: about US$0.002 more for an 8-picture post by our estimate (roughly 2,000 tokens a picture on Haiku 5.5), up to about US$0.005 for 18 pictures. `saved_imports.usage` has the real figure.
- Instagram gives no picture list to a plain page load, so its pictures still need screenshots.
