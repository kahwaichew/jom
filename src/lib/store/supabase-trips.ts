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
  constructor(private readonly db: SupabaseClient) {}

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
    const { data, error } = await this.db.from("trips").select(COLUMNS).eq("id", id).maybeSingle<TripRow>();
    if (error) throw new Error(`Could not load trip: ${error.message}`);
    return data ? rowToTrip(data) : null;
  }

  async listByOwner(ownerId: string) {
    const { data, error } = await this.db
      .from("trips")
      .select(COLUMNS)
      .eq("owner_id", ownerId)
      .order("created_at", { ascending: false })
      .returns<TripRow[]>();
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
    const { data, error } = await this.db.from("trips").update(row).eq("id", id).select(COLUMNS).single<TripRow>();
    if (error) throw new Error(`Could not update trip: ${error.message}`);
    return rowToTrip(data);
  }

  async delete(id: string) {
    const { error } = await this.db.from("trips").delete().eq("id", id);
    if (error) throw new Error(`Could not delete trip: ${error.message}`);
  }
}
