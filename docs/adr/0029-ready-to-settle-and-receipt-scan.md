# 0029. Settle once everyone is ready, and scan receipts

Date: 2026-12-22 · Status: Accepted · Extends [0028](0028-split-bill.md)

## Context
Chew's feedback on the first Budget tab: say "Paid by you and split equally" in one line, add percentages, and settle at the end of the trip, when every member has said they've added everything. Keying in a shared meal item by item is slow, so paid users should be able to scan the receipt.

## Decision
- **Ready is per member.** `bill_people.ready_at` is set by the member (or the owner, for someone who has gone quiet). Until every member is ready, people see "So far you owe" and no payments. After that, the final amounts appear, each with a Settled button. People without Jom don't need to be ready.
- **Adding, changing or deleting an expense takes back your own ready**, nobody else's. The database refuses a payment while anyone isn't ready.
- **The same payment can't be marked twice.** The payer and the person paid may both tap Settled, or one may tap again before the screen updates. An identical payment within 10 minutes is refused.
- **Percentages** are kept in hundredths of a percent and must make exactly 100%. Amounts are stored as well, so balances never recompute them.
- **Receipts are read by Claude, split by code.** Haiku 5.5 copies the lines and prices out of up to 3 photos and is told not to correct them. Code shares each item among whoever had it, then spreads service, tax and discounts in proportion to what each person ordered. If the lines don't match the printed total, the screen says so.
- **A scan ends in the normal expense form**, split by exact amounts. Nothing is saved before that, and the items aren't kept. Photos are read once and not stored.
- **A scan costs 1 AI edit**, shown first on the cost sheet and given back if nothing could be read. It uses the existing allowance, so there is no new meter.
- **Paid plans only** (Chew). No plan is on sale yet, so today that means test accounts (`quota_overrides`); others see it locked. The server action checks the tier too.

## Consequences
- One member who never taps ready holds up the group until the owner marks them ready.
- Two genuine, identical payments between the same people need 10 minutes between them.
- To change who had what after saving, edit the amounts or scan again.
- Reading accuracy on real receipts (faded, handwritten, non-Latin) still has to be measured in UAT.
