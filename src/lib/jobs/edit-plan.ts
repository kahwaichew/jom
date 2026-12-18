import { tripLegs } from "@/lib/domain/schemas";
import { getTripEditor, type TripEditor } from "@/lib/llm/trip-editor";
import { CuratedProvider } from "@/lib/maps/providers/curated";
import { resolveProvider } from "@/lib/maps/registry";
import type { MapProvider } from "@/lib/maps/types";
import { EditError, editWithClaude } from "@/lib/planner/ai-edit";
import { type QuotaStore, refundUnits } from "@/lib/quota/quota";
import type { CityPoolStore } from "@/lib/spots/store";
import { type CityPool, cityKey } from "@/lib/spots/types";
import type { TripRepository } from "@/lib/store/trips";
import { reportError } from "@/lib/observability/report";

type Deps = {
  trips: TripRepository;
  quota: QuotaStore;
  pools: CityPoolStore;
  editor: TripEditor | null;
  provider?: MapProvider;
};

/**
 * Background job: run one AI edit and leave its proposal on the trip for the
 * traveller to preview (ADR 0014). Idempotent: does nothing unless that edit is
 * still running. On failure, or when nothing changed, the AI edit is refunded.
 */
export async function runEditPlanJob(tripId: string, editId: string, deps: Deps): Promise<void> {
  const { trips, quota } = deps;
  const trip = await trips.get(tripId);
  const edit = trip?.edit;
  if (!trip?.plan || !edit || edit.id !== editId || edit.status !== "running") return;
  const log = (step: string, detail?: unknown) => console.info(`[edit ${editId}] ${step}`, detail ?? "");
  const started = Date.now();
  try {
    if (!deps.editor) throw new EditError("AI edits need Claude, which isn't connected right now.");
    const legs = tripLegs(trip.preferences);
    const stored = await deps.pools.getMany(legs.map((l) => cityKey(l.city, l.country))).catch(() => new Map<string, CityPool>());
    const spotPools = legs.map((l) => ({ city: l.city, country: l.country, spots: stored.get(cityKey(l.city, l.country))?.spots ?? [] }));
    const result = await editWithClaude(trip.preferences, trip.plan, edit.request, edit.days, {
      provider: deps.provider ?? resolveProvider(trip.preferences.country).provider,
      curated: new CuratedProvider(),
      editor: deps.editor,
      spotPools,
      log,
    });
    await trips.update(tripId, {
      edit: { ...edit, status: "ready", proposal: result.proposal, changes: result.changes, summary: result.summary },
    });
    await quota.record(trip.ownerId, editId, result.usage).catch((e) => console.error(`[edit ${editId}] usage log failed`, e));
    log(`done in ${Date.now() - started} ms`, `US$${result.usage.costUsd.toFixed(5)}`);
  } catch (e) {
    const message = e instanceof EditError ? e.message : "Something went wrong with this edit.";
    console.error(`[edit ${editId}] failed`, e);
    if (!(e instanceof EditError)) reportError(e, { area: "edit-plan", ids: { tripId, editId } });
    await trips.update(tripId, { edit: { ...edit, status: "failed", error: `${message} Your AI edit was not used.` } });
    await refundUnits(quota, trip.ownerId, editId, edit.units);
  }
}

export function editPlanDeps(stores: { trips: TripRepository; quota: QuotaStore }, pools: CityPoolStore): Deps {
  return { trips: stores.trips, quota: stores.quota, pools, editor: getTripEditor() };
}
