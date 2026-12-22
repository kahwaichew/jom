# 0028. Split bill: whole minor units, saved rates, fewest payments

Date: 2026-12-22 · Status: Accepted

## Context
Phase 3 of the roadmap: everyone in a group trip keys in what they paid, and the group clears the bill afterwards. The approved design is a Budget tab with the trip total, one line saying what you owe, and the expense list. Trips abroad mix currencies, and some travellers (a parent, a child) will never install Jom.

## Decision
- **Money is integers.** Amounts are stored as whole minor units (cents, whole yen) in the currency they were paid in. Shares are stored too and must add up to the amount, checked in the database. Leftover cents go to the largest remainder, so nothing is lost or invented.
- **The rate is saved with each expense.** A trip settles in one currency, by default the first country's. An expense in another currency keeps the rate used that day, prefilled and editable (a card's rate differs). Balances never move because a rate did. Rates come from ExchangeRate-API's open endpoint: free, no key, wide coverage, credit link required. If it's down, people type the rate.
- **Changing the settling currency** is the owner's, converts everything once, and is locked after the first payment.
- **Balances are computed, not stored.** `summarise()` derives them from the expenses each time. A payment is an expense of kind `payment` from one person to another, so it uses the same sums.
- **Fewest payments, exactly.** People whose balances cancel out settle among themselves, so the best answer splits everyone into as many zero-sum groups as possible. That is NP-hard in general but instant for a trip: a subset DP for up to 16 people with a balance, and largest-to-largest beyond that.
- **`bill_people`, separate from `trip_members`.** It holds members (kept in step by triggers) and guests without Jom. Someone who leaves stays on the bill; a deleted account keeps its amounts under "Former traveller".
- **Who can change what:** any member adds; the person who added an expense, or the owner, changes or deletes it. Writes go through functions only, as with polls (ADR 0026). The client makes the expense id, so a retry can't add it twice.
- **Free:** no AI, no quota, no cost sheet. Jom records payments and never moves money.

## Consequences
- One payer per expense, and equal or exact splits. Several payers, percentages, receipt scanning and reminders can come later.
- A guest who later joins the trip appears twice; their old expenses have to be edited by hand.
- Debts are simplified across the group, so you may owe someone you never shared a bill with.
- The Budget tab is kept for offline reading, but adding needs a connection.
