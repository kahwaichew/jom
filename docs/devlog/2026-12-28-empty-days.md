# 2026-12-28: a pasted plan came back mostly empty

**Reported by Chew**
- The Yunnan plan only repeated the pasted bookings and meals; three days were empty.
- A hotel with many branches was pinned at the wrong one.

**Found**
- Nothing new in Sentry, so the main planner made this plan, not the backup.
- Nothing told Claude that a day was empty, and in mainland China Jom dropped every place Claude named because the Amap adapter had no name lookup.
- Hotels went through an address geocoder.

**Done**
- See [ADR 0039](../adr/0039-open-hours-and-chinese-maps.md). Also: names no longer show twice, and the place next door is a walk, not a taxi.

**Learned**
- Each map provider needs the same abilities, not just the same interface. An optional method that is missing fails silently.
