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
    P --> W[PlanWriter port]
    R[(TripRepository port)]
  end
  MP --> G[Google Places]
  MP --> A[Amap]
  MP --> N[NAVER Search]
  MP --> C[Curated starter lists]
  W --> H[Claude Haiku 5.5]
  R --> DB[(Supabase Postgres + RLS)]
  UI --> SA
  UI -->|read| R
```

| Module | Path | What it owns |
|---|---|---|
| Domain | `src/lib/domain` | Zod schemas shared by forms, actions, storage and LLM output |
| Maps | `src/lib/maps` | Provider port, adapters, country rule, WGS-84/GCJ-02, travel estimates |
| Planner | `src/lib/planner` | Needs, ranking, clustering, schedule, stays, pipeline |
| LLM | `src/lib/llm` | PlanWriter port, Anthropic and mock writers, pricing |
| Booking | `src/lib/booking` | Hotel and ticket deep links per partner and country |
| Quota | `src/lib/quota` | AI actions, limits, confirm copy, reserve and refund |
| Jobs | `src/lib/jobs` | Queue port; plan, edit and city-pool jobs; Inngest functions (`/api/inngest`, ADR 0019) |
| Store | `src/lib/store` | Trip repository port and adapters |

Decisions behind this layout are in [adr/](adr/README.md).
