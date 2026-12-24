-- Where a plan in progress is (ADR 0031): {"stage","updatedAt","runner"}.
-- Written by the plan job as it works. The trip page shows it, and a trip whose
-- job stopped reporting is failed and refunded instead of loading forever.
-- Existing grants and policies on trips cover the column.
alter table public.trips add column progress jsonb;
