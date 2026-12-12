# 0001. Record architecture decisions

Date: 2026-12-12 · Status: Accepted

## Context
Jom is built solo and part-time, and it doubles as a portfolio case study. Interviewers ask "why did you choose this" more than "what did you use", and the reasons fade within weeks.

## Decision
Keep lightweight ADRs in `docs/adr/` and a short dated devlog in `docs/devlog/`. Each ADR fits on one screen.

## Options rejected
- A wiki or Notion page: drifts away from the code and is not reviewed in pull requests.
- No record: the case study would have to be reconstructed from memory.

## Consequences
Every pull request that makes a real choice adds or updates an ADR. The devlog records what was built, learned and spent each week.
