import type { SupabaseClient } from "@supabase/supabase-js";
import { Place } from "@/lib/domain/schemas";
import type { UsageRecord } from "@/lib/quota/quota";
import { SavedPlace, SourceKind } from "./types";

export type NewSavedPlace = Omit<SavedPlace, "id" | "createdAt">;

/** Saved places and the import log, per traveller. See migration 20261219. */
export interface SavedStore {
  list(ownerId: string): Promise<SavedPlace[]>;
  /** Places saved in one city (matched case-insensitively), for planning. */
  forCity(
    ownerId: string,
    city: string,
    country: string,
  ): Promise<SavedPlace[]>;
  /** Adds places, skipping ones already saved (same map place). Returns the ones added. */
  add(items: NewSavedPlace[]): Promise<SavedPlace[]>;
  remove(ownerId: string, id: string): Promise<void>;
  importsThisMonth(ownerId: string, now?: Date): Promise<number>;
  logImport(
    ownerId: string,
    entry: { id: string; linkHash: string; found: number; usage?: UsageRecord },
  ): Promise<void>;
  /** Shared extraction cache by content hash, so a popular post is read once. */
  cached(linkHash: string): Promise<unknown | null>;
  cache(
    linkHash: string,
    kind: SourceKind,
    url: string | undefined,
    extracted: unknown,
  ): Promise<void>;
}

const monthStart = (d: Date) =>
  new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1)).toISOString();
const placeKey = (p: { place: Place }) =>
  `${p.place.provider}|${p.place.providerPlaceId}`;
const sameCity = (a: string, b: string) =>
  a.trim().toLowerCase() === b.trim().toLowerCase();

export class MemorySavedStore implements SavedStore {
  private items: SavedPlace[] = [];
  private imports: { ownerId: string; at: string }[] = [];
  private sources = new Map<string, unknown>();

  async list(ownerId: string) {
    return structuredClone(
      this.items
        .filter((i) => i.ownerId === ownerId)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    );
  }
  async forCity(ownerId: string, city: string, country: string) {
    return (await this.list(ownerId)).filter(
      (i) => i.country === country.toUpperCase() && sameCity(i.city, city),
    );
  }
  async add(items: NewSavedPlace[]) {
    const added: SavedPlace[] = [];
    for (const item of items) {
      if (
        this.items.some(
          (i) => i.ownerId === item.ownerId && placeKey(i) === placeKey(item),
        )
      )
        continue;
      const saved = {
        ...structuredClone(item),
        id: crypto.randomUUID(),
        createdAt: new Date().toISOString(),
      };
      this.items.push(saved);
      added.push(saved);
    }
    return added;
  }
  async remove(ownerId: string, id: string) {
    this.items = this.items.filter(
      (i) => !(i.ownerId === ownerId && i.id === id),
    );
  }
  async importsThisMonth(ownerId: string, now = new Date()) {
    return this.imports.filter(
      (i) => i.ownerId === ownerId && i.at >= monthStart(now),
    ).length;
  }
  async logImport(ownerId: string) {
    this.imports.push({ ownerId, at: new Date().toISOString() });
  }
  async cached(linkHash: string) {
    return this.sources.get(linkHash) ?? null;
  }
  async cache(
    linkHash: string,
    _kind: SourceKind,
    _url: string | undefined,
    extracted: unknown,
  ) {
    this.sources.set(linkHash, extracted);
  }
}

const g = globalThis as unknown as { __jomSaved?: MemorySavedStore };
export function memorySavedStore(): MemorySavedStore {
  g.__jomSaved ??= new MemorySavedStore();
  return g.__jomSaved;
}

type Row = {
  id: string;
  owner_id: string;
  city: string;
  country: string;
  place: unknown;
  tip: string | null;
  source_url: string | null;
  source_kind: string;
  created_at: string;
};

function fromRow(r: Row): SavedPlace | null {
  const parsed = SavedPlace.safeParse({
    id: r.id,
    ownerId: r.owner_id,
    city: r.city,
    country: r.country,
    place: r.place,
    tip: r.tip ?? undefined,
    sourceUrl: r.source_url ?? undefined,
    sourceKind: r.source_kind,
    createdAt: r.created_at,
  });
  return parsed.success ? parsed.data : null;
}

/**
 * `db` acts as the signed-in user (row-level security: own rows only).
 * `systemDb` (secret key) writes the shared extraction cache in `sources`.
 */
export class SupabaseSavedStore implements SavedStore {
  constructor(
    private readonly db: SupabaseClient,
    private readonly systemDb?: SupabaseClient,
  ) {}

  async list(ownerId: string) {
    const { data, error } = await this.db
      .from("saved_places")
      .select("*")
      .eq("owner_id", ownerId)
      .order("created_at", { ascending: false });
    if (error) throw new Error(`saved_places list failed: ${error.message}`);
    return (data as Row[]).flatMap((r) => fromRow(r) ?? []);
  }

  async forCity(ownerId: string, city: string, country: string) {
    const { data, error } = await this.db
      .from("saved_places")
      .select("*")
      .eq("owner_id", ownerId)
      .eq("country", country.toUpperCase())
      .ilike("city", city.trim());
    if (error) throw new Error(`saved_places read failed: ${error.message}`);
    return (data as Row[]).flatMap((r) => fromRow(r) ?? []);
  }

  async add(items: NewSavedPlace[]) {
    if (!items.length) return [];
    const rows = items.map((i) => ({
      owner_id: i.ownerId,
      city: i.city,
      country: i.country.toUpperCase(),
      place: i.place,
      provider: i.place.provider,
      provider_place_id: i.place.providerPlaceId,
      tip: i.tip ?? null,
      source_url: i.sourceUrl ?? null,
      source_kind: i.sourceKind,
    }));
    const { data, error } = await this.db
      .from("saved_places")
      .upsert(rows, {
        onConflict: "owner_id,provider,provider_place_id",
        ignoreDuplicates: true,
      })
      .select("*");
    if (error) throw new Error(`saved_places insert failed: ${error.message}`);
    return (data as Row[]).flatMap((r) => fromRow(r) ?? []);
  }

  async remove(ownerId: string, id: string) {
    const { error } = await this.db
      .from("saved_places")
      .delete()
      .eq("owner_id", ownerId)
      .eq("id", id);
    if (error) throw new Error(`saved_places delete failed: ${error.message}`);
  }

  async importsThisMonth(ownerId: string, now = new Date()) {
    const { count, error } = await this.db
      .from("saved_imports")
      .select("id", { count: "exact", head: true })
      .eq("owner_id", ownerId)
      .gte("created_at", monthStart(now));
    if (error) throw new Error(`saved_imports count failed: ${error.message}`);
    return count ?? 0;
  }

  async logImport(
    ownerId: string,
    entry: { id: string; linkHash: string; found: number; usage?: UsageRecord },
  ) {
    const { error } = await this.db
      .from("saved_imports")
      .insert({
        id: entry.id,
        owner_id: ownerId,
        link_hash: entry.linkHash,
        found: entry.found,
        usage: entry.usage ?? null,
      });
    if (error) throw new Error(`saved_imports insert failed: ${error.message}`);
  }

  async cached(linkHash: string) {
    const { data } = await this.db
      .from("sources")
      .select("extracted")
      .eq("link_hash", linkHash)
      .maybeSingle();
    return (data as { extracted: unknown } | null)?.extracted ?? null;
  }

  async cache(
    linkHash: string,
    kind: SourceKind,
    url: string | undefined,
    extracted: unknown,
  ) {
    if (!this.systemDb) return;
    await this.systemDb
      .from("sources")
      .upsert(
        { link_hash: linkHash, kind, url: url ?? null, extracted },
        { onConflict: "link_hash" },
      );
  }
}
