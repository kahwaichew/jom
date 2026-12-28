# 2026-12-28: a limit on place searches

**Asked by Chew**
- Google's limit on place searches is not set either. Add one inside Jom, like the one for travel times.

**Done**
- 200 a day, set by `JOM_GOOGLE_PLACES_A_DAY`. See [ADR 0041](../adr/0041-daily-limit-on-place-searches.md).

**Learned**
- Most callers treated a failed search as "not found". With a limit that would have told travellers their hotel doesn't exist, so "nobody looked" is now its own answer.
