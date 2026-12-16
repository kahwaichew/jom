import type { SupabaseClient } from "@supabase/supabase-js";
import { Trip } from "@/lib/domain/schemas";
import type { TripRepository } from "./trips";

type TripRow = {
  id: string;
  owner_id: string;
  status: Trip["status"];
  preferences: unknown;
  plan: unknown;
  error: string | null;
  usage: unknown;
  versions?: unknown;
  edit?: unknown;
  created_at: string;
};

const COLUMNS = "id, owner_id, status, preferences, plan, error, usage, versions, edit, created_at";
/** Before migration 20261218 (AI edits) the trips table has no versions or edit column. */
const COLUMNS_BEFORE_EDITS = "id, owner_id, status, preferences, plan, error, usage, created_at";
const MISSING_COLUMN = "42703";
const EDITS_NOT_SET_UP = "AI edits are not set up yet: run migration 20261218000000_ai_edits.sql in the Supabase SQL Editor.";

export function rowToTrip(r: TripRow): Trip {
  return Trip.parse({
    id: r.id,
    ownerId: r.owner_id,
    createdAt: r.created_at,
    status: r.status,
    preferences: r.preferences,
    plan: r.plan ?? null,
    error: r.error,
    usage: r.usage ?? null,
    versions: r.versions ?? [],
    edit: r.edit ?? null,
  });
}

/**
 * Trips in Postgres. With a request client, row-level security limits every
 * query to the signed-in user; with the system client (jobs), callers scope by id.
 */
export class SupabaseTripRepository implements TripRepository {
  /** False once the database turns out to be missing the AI edit columns, so trips still load. */
  private hasEditColumns = true;

  constructor(private readonly db: SupabaseClient) {}

  private columns() {
    return this.hasEditColumns ? COLUMNS : COLUMNS_BEFORE_EDITS;
  }

  /** Runs a select; if the AI edit columns are missing, logs it once and retries without them. */
  private async withColumns<T>(run: (columns: string) => PromiseLike<{ data: T; error: { code?: string; message: string } | null }>) {
    let result = await run(this.columns());
    if (result.error?.code === MISSING_COLUMN && this.hasEditColumns) {
      console.error(`[trips] ${EDITS_NOT_SET_UP}`);
      this.hasEditColumns = false;
      result = await run(this.columns());
    }
    return result;
  }

  async create(trip: Trip) {
    const { error } = await this.db.from("trips").insert({
      id: trip.id,
      owner_id: trip.ownerId,
      status: trip.status,
      preferences: trip.preferences,
      plan: trip.plan,
      error: trip.error,
      usage: trip.usage,
    });
    if (error) throw new Error(`Could not save trip: ${error.message}`);
    return trip;
  }

  async get(id: string) {
    const { data, error } = await this.withColumns((cols) => this.db.from("trips").select(cols).eq("id", id).maybeSingle<TripRow>());
    if (error) throw new Error(`Could not load trip: ${error.message}`);
    return data ? rowToTrip(data) : null;
  }

  async listByOwner(ownerId: string) {
    const { data, error } = await this.withColumns((cols) =>
      this.db.from("trips").select(cols).eq("owner_id", ownerId).order("created_at", { ascending: false }).returns<TripRow[]>(),
    );
    if (error) throw new Error(`Could not list trips: ${error.message}`);
    return (data ?? []).map(rowToTrip);
  }

  async update(id: string, patch: Partial<Omit<Trip, "id" | "ownerId">>) {
    const row: Record<string, unknown> = {};
    if (patch.status !== undefined) row.status = patch.status;
    if (patch.plan !== undefined) row.plan = patch.plan;
    if (patch.error !== undefined) row.error = patch.error;
    if (patch.usage !== undefined) row.usage = patch.usage;
    if (patch.preferences !== undefined) row.preferences = patch.preferences;
    if (patch.versions !== undefined) row.versions = patch.versions;
    if (patch.edit !== undefined) row.edit = patch.edit;
    const { data, error } = await this.withColumns((cols) => this.db.from("trips").update(row).eq("id", id).select(cols).single<TripRow>());
    if (error?.code === MISSING_COLUMN || error?.code === "PGRST204") throw new Error(EDITS_NOT_SET_UP);
    if (error || !data) throw new Error(`Could not update trip: ${error?.message ?? "not found"}`);
    return rowToTrip(data);
  }

  async delete(id: string) {
    const { error } = await this.db.from("trips").delete().eq("id", id);
    if (error) throw new Error(`Could not delete trip: ${error.message}`);
  }
}
