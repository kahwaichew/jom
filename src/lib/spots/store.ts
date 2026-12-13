import type { SupabaseClient } from "@supabase/supabase-js";
import { type CityPool, CityPhoto, needsBuild, PoolStatus, Spot } from "./types";

/**
 * Storage port for city pools. One row per city, shared by every user, so
 * only the server (secret key) reads and writes it. See migration 20261216.
 */
export interface CityPoolStore {
  get(cityKey: string): Promise<CityPool | null>;
  getMany(cityKeys: string[]): Promise<Map<string, CityPool>>;
  save(pool: CityPool): Promise<void>;
}

/**
 * Marks a pool as building if it is missing, stale or stuck. Returns false when
 * a fresh pool exists or another build is running, so callers skip the work.
 */
export async function claimBuild(
  store: CityPoolStore,
  key: string,
  city: string,
  country: string,
  now = new Date(),
  opts: { aiAvailable?: boolean } = {},
): Promise<boolean> {
  const existing = await store.get(key);
  if (!needsBuild(existing, now.getTime(), opts)) return false;
  await store.save({
    cityKey: key,
    city,
    country,
    status: "building",
    spots: existing?.spots ?? [],
    photo: existing?.photo ?? null,
    updatedAt: now.toISOString(),
  });
  return true;
}

export class MemoryCityPoolStore implements CityPoolStore {
  private pools = new Map<string, CityPool>();
  async get(key: string) {
    const p = this.pools.get(key);
    return p ? structuredClone(p) : null;
  }
  async getMany(keys: string[]) {
    const out = new Map<string, CityPool>();
    for (const k of keys) {
      const p = this.pools.get(k);
      if (p) out.set(k, structuredClone(p));
    }
    return out;
  }
  async save(pool: CityPool) {
    this.pools.set(pool.cityKey, structuredClone(pool));
  }
}

const g = globalThis as unknown as { __jomPools?: CityPoolStore };
export function memoryCityPoolStore(): CityPoolStore {
  g.__jomPools ??= new MemoryCityPoolStore();
  return g.__jomPools;
}

type Row = { city_key: string; city: string; country: string; status: string; spots: unknown; photo: unknown; updated_at: string };

function fromRow(r: Row): CityPool {
  const spots = Spot.array().safeParse(r.spots);
  const photo = CityPhoto.safeParse(r.photo);
  return {
    cityKey: r.city_key,
    city: r.city,
    country: r.country,
    status: PoolStatus.catch("failed").parse(r.status),
    spots: spots.success ? spots.data : [],
    photo: photo.success ? photo.data : null,
    updatedAt: r.updated_at,
  };
}

export class SupabaseCityPoolStore implements CityPoolStore {
  constructor(private readonly db: SupabaseClient) {}

  async get(key: string) {
    const { data, error } = await this.db.from("city_pools").select("*").eq("city_key", key).maybeSingle();
    if (error) throw new Error(`Could not load city pool: ${error.message}`);
    return data ? fromRow(data as Row) : null;
  }

  async getMany(keys: string[]) {
    const out = new Map<string, CityPool>();
    if (keys.length === 0) return out;
    const { data, error } = await this.db.from("city_pools").select("*").in("city_key", keys);
    if (error) throw new Error(`Could not load city pools: ${error.message}`);
    for (const r of (data ?? []) as Row[]) out.set(r.city_key, fromRow(r));
    return out;
  }

  async save(p: CityPool) {
    const { error } = await this.db.from("city_pools").upsert({
      city_key: p.cityKey,
      city: p.city,
      country: p.country,
      status: p.status,
      spots: p.spots,
      photo: p.photo,
      updated_at: p.updatedAt,
    });
    if (error) throw new Error(`Could not save city pool: ${error.message}`);
  }
}
