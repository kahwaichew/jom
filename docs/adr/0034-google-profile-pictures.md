# 0034. Google profile pictures for trip mates

Date: 2026-12-25 · Status: Accepted

## Context
Trip groups and chat showed a coloured letter for each person. Google already sends a picture link at sign-in, so Chew asked to show the picture instead.

## Decision
- **Keep the link, not the picture.** `profiles.avatar_url` is filled by triggers on `auth.users` at sign-up and whenever Google sign-in refreshes the metadata, and backfilled for existing accounts. Browsers load the picture from Google.
- **Trip mates only.** The existing `profiles` policy already limits reading to people who share a trip. Public plans, their comments and the invite preview keep the letter.
- **Google's picture host only.** Users can edit their own sign-in metadata, and an image on another host could log every trip mate's IP address. Any other link is dropped by the trigger and refused by a check constraint. Users have no update grant on the column.
- **The letter stays underneath** (`PictureOrLetter`), so it shows while loading, offline, when the picture fails, and for email sign-ins.

## Consequences
- No cost, no new Google permission, no new keys.
- Until migration `20261231000000_profile_pictures.sql` runs, everyone keeps their letter.
- Someone with no Google photo may show Google's own generated letter.
- A changed Google picture appears after the person next signs in to Jom.
