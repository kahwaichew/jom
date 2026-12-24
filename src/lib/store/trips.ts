import type { PlanProgress, Trip } from "@/lib/domain/schemas";

/**
 * Storage port for trips. Supabase in real deployments (see supabase-trips.ts),
 * in-memory when Supabase is not configured. See docs/adr/0006 and 0009.
 */
export interface TripRepository {
  create(trip: Trip): Promise<Trip>;
  get(id: string): Promise<Trip | null>;
  listByOwner(ownerId: string): Promise<Trip[]>;
  update(id: string, patch: Partial<Omit<Trip, "id" | "ownerId">>): Promise<Trip>;
  /** Notes what the plan job is doing, while the trip is generating. Best effort: never throws. */
  reportProgress(id: string, progress: PlanProgress): Promise<void>;
  /** Deletes a trip. Usage stays in the ledger: deleting never refunds a plan. */
  delete(id: string): Promise<void>;
}

export class MemoryTripRepository implements TripRepository {
  private trips = new Map<string, Trip>();

  async create(trip: Trip) {
    this.trips.set(trip.id, structuredClone(trip));
    return trip;
  }
  async get(id: string) {
    const t = this.trips.get(id);
    return t ? structuredClone(t) : null;
  }
  async listByOwner(ownerId: string) {
    return [...this.trips.values()]
      .filter((t) => t.ownerId === ownerId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((t) => structuredClone(t));
  }
  async update(id: string, patch: Partial<Omit<Trip, "id" | "ownerId">>) {
    const t = this.trips.get(id);
    if (!t) throw new Error(`Trip ${id} not found`);
    const next = { ...t, ...patch };
    this.trips.set(id, next);
    return structuredClone(next);
  }
  async reportProgress(id: string, progress: PlanProgress) {
    const t = this.trips.get(id);
    if (t?.status === "generating") this.trips.set(id, { ...t, progress });
  }
  async delete(id: string) {
    this.trips.delete(id);
  }
}

// Survive dev hot reloads: keep one instance on globalThis.
const g = globalThis as unknown as { __jomTrips?: TripRepository };
export function memoryTripRepository(): TripRepository {
  g.__jomTrips ??= new MemoryTripRepository();
  return g.__jomTrips;
}
