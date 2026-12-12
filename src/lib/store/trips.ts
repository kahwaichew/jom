import type { Trip } from "@/lib/domain/schemas";

/**
 * Storage port for trips. Phase 1 ships an in-memory adapter so the app runs
 * with no database; the Supabase adapter (same interface, row-level security
 * by owner) lands with sign-in. See docs/adr/0005-storage-and-auth-order.md.
 */
export interface TripRepository {
  create(trip: Trip): Promise<Trip>;
  get(id: string): Promise<Trip | null>;
  listByOwner(ownerId: string): Promise<Trip[]>;
  update(id: string, patch: Partial<Omit<Trip, "id" | "ownerId">>): Promise<Trip>;
}

class MemoryTripRepository implements TripRepository {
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
}

// Survive dev hot reloads: keep one instance on globalThis.
const g = globalThis as unknown as { __jomTrips?: TripRepository };
export function getTripRepository(): TripRepository {
  g.__jomTrips ??= new MemoryTripRepository();
  return g.__jomTrips;
}
