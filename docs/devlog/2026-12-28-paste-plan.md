# 2026-12-28: pasted plans could not be read

**Reported by Chew**
- Pasting an 8-day Yunnan timetable answered "Jom couldn't read those bookings just now".

**Found**
- The text was fine. Sentry showed the Claude API refusing the request itself: "The compiled grammar is too large". The answer format had grown too big, so any pasted plan would fail, and trying again could not help.

**Done**
- The format is described in the prompt and checked in code, with one chance for Claude to correct itself. See the update in [ADR 0018](../adr/0018-fill-trip-form-from-bookings.md).

**Learned**
- Tests with a fake Claude never see limits the real API sets. Try one real import after growing an answer format.
