# Architecture

```mermaid
flowchart LR
  subgraph Browser["Browser (PWA)"]
    UI[Next.js pages]
  end
  subgraph Server["Next.js server (Vercel)"]
    SA[Server actions] --> Q[Quota: reserve]
    SA --> J[Job queue port]
    J --> P[Planning pipeline]
    P --> MP[MapProvider port]
    P --> AG[Planning agent]
    AG --> T[Agent tools + plan checker]
    T --> MP
    P --> W[PlanWriter port, fallback notes]
    R[(TripRepository port)]
  end
  MP --> G[Google Places]
  MP --> A[Amap, off by default]
  MP --> N[NAVER Search]
  MP --> C[Claude, where no map service is set up]
  AG --> S[Claude Sonnet 5.5]
  W --> H[Claude Haiku 5.5]
  R --> DB[(Supabase Postgres + RLS)]
  UI --> SA
  UI -->|read| R
```

| Module | Path | What it owns |
|---|---|---|
| Domain | `src/lib/domain` | Zod schemas shared by forms, actions, storage and LLM output |
| Maps | `src/lib/maps` | Provider port, adapters, country rule, WGS-84/GCJ-02, travel estimates |
| Public plans | `src/lib/public`, `src/lib/badges` | The cleaned public copy, likes, copies, comments, reports; badges and stamps |
| Planner | `src/lib/planner` | Pipeline, planning agent tools and plan checker (`agent/`), code planner fallback |
| LLM | `src/lib/llm` | Planning agent loop (`trip-agent.ts`), one-call planner, editor, readers, pricing |
| Booking | `src/lib/booking` | Hotel and ticket deep links per partner and country |
| Quota | `src/lib/quota` | AI actions, limits, confirm copy, reserve and refund |
| Jobs | `src/lib/jobs` | Queue port; plan, edit and city-pool jobs; Inngest functions (`/api/inngest`, ADR 0019) |
| Bills | `src/lib/bills` | Split bill: money as minor units, balances and fewest payments, exchange rates, receipt splitting, store (ADR 0028, 0029) |
| Guide | `src/lib/guide` | PDF travel guide: text writer per language, free photos, fonts, page layout, store (ADR 0030) |
| Store | `src/lib/store` | Trip repository port and adapters |

## The planning agent (ADR 0021)

Claude plans the trip with tools and resolves what Jom's checker finds until the plan passes. The checker reports hard facts and hints; it never makes a planning choice. Each Claude turn and each turn's map lookups is a durable Inngest step.

```mermaid
sequenceDiagram
  participant J as Plan job (Inngest)
  participant C as Claude Sonnet 5.5
  participant T as Tools (code)
  participant M as Map provider
  J->>M: gather-map: city centres, places to eat, booked hotels
  J->>C: agent-turn-1: trip, places, skill, tools
  C-->>J: get_opening_hours, get_travel_times
  J->>T: agent-tools-1
  T->>M: look up missing hours
  T-->>J: results
  J->>C: agent-turn-2: tool results
  C-->>J: submit_plan(whole plan)
  J->>T: checkPlan: hard facts only (hours, overlaps, impossible travel, tickets, nights)
  T-->>J: 1 fact to resolve + hints
  J->>C: agent-turn-3: "closed on Mondays"
  C-->>J: revise_days(day 1, day 2)
  J->>T: checkPlan
  T-->>J: accepted
  J->>M: verify-places: look up places Claude named itself
  J->>J: save plan
```

Limits per plan: 10 turns, 4 checks, US$0.25, 4 map searches, 8 hours lookups. If the agent fails, the code planner makes the plan instead.

Decisions behind this layout are in [adr/](adr/README.md).
