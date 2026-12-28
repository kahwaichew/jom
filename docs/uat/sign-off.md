# UAT sign-off

| | |
|---|---|
| Release | Jom phases 1 to 5, tested for the portfolio (no public launch planned now) |
| Build | `main` @ `b0deb08` (Dec 28, 2026) |
| Rounds run | [Round 1](round-1.md) (Dec 21 to 28, 4 testers: 2 iPhone Home Screen app, 1 Android, 1 Windows) |
| Must cases run by 3 or more testers | 9 of 65 |
| Must cases passed (≥ 80% of testers) | 8 of 65 (UAT-17 was 3 of 4) |
| Must cases with 1 or 2 testers | 16, the rest accepted by the product owner |
| Must cases not run | 40, accepted by the product owner |
| Open Critical and High defects | 0 (target 0) |
| Defects reported | 20: 15 closed after retest, 4 fixed but not retested, 1 withdrawn, 1 partly fixed |
| Average SUS | Not collected (target ≥ 68) |
| "Would follow this plan" | 4.0 / 5 (target ≥ 4) |
| Respected inputs and trust in hours and travel (one combined score) | 4.5 / 5 |
| Agent plans accepted by checker | Not collected (target ≥ 90%) |

## Known issues accepted
| Issue | Severity | Why it is acceptable now | Planned fix |
|---|---|---|---|
| 56 must cases have fewer than 3 testers (40 not run) | – | No public launch now; the round is closed for the portfolio | Run them before any launch, using the solo, pair and follow-up parts in the README |
| UAT-17 at 75% (T1 rated 3.5) | – | T1 had already planned her trip and stayed with her own plan; average is 4.0 | Re-ask after more testers |
| SUS and planning-agent metrics not collected | – | Round closed before the follow-up week | Collect in the next round |
| D3, D4, D14, D18 fixed but not retested by a tester | – | Fixes merged; no launch now | Retest before launch |
| D13: no photos of each stop | Low | Cost of Google place photos (ADR 0022) | Revisit with the pricing work |
| Agoda opens the whole city, not the area | – | Product owner's choice (PR 70) | None planned |
| Testers worry that nearly every action uses a credit | – | Main "what would stop you" finding; no launch yet | Plan spending and the subscription again before launch |

## Decision
- [ ] **Go**: Jom is accepted for launch.
- [x] **Closed for the portfolio**: UAT round 1 is complete as a record of the process. Jom is **not** accepted for a public launch until the remaining must cases are tested.
- [ ] **No go**: run another round after the fixes listed above.

Signed: ____________ (Chew, product owner) · Date: ____________
