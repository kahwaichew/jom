import type { SupabaseClient } from "@supabase/supabase-js";
import { GUIDE_NOT_SET_UP, type GuideLang, GuideText } from "./types";

/** Guide text per trip and language (migration 20261228, ADR 0030). Members read, the owner writes. */
export interface GuideStore {
  /** Every language written so far. Null when the migration has not been run yet. */
  all(tripId: string): Promise<Partial<Record<GuideLang, GuideText>> | null>;
  save(tripId: string, lang: GuideLang, text: GuideText): Promise<void>;
}

export class MemoryGuideStore implements GuideStore {
  private rows = new Map<string, Partial<Record<GuideLang, GuideText>>>();
  async all(tripId: string) {
    return structuredClone(this.rows.get(tripId) ?? {});
  }
  async save(tripId: string, lang: GuideLang, text: GuideText) {
    this.rows.set(tripId, { ...this.rows.get(tripId), [lang]: structuredClone(text) });
  }
}

const notSetUp = (code?: string) => code === "42P01" || code === "PGRST205";

export class SupabaseGuideStore implements GuideStore {
  constructor(private readonly db: SupabaseClient) {}
  async all(tripId: string) {
    const { data, error } = await this.db.from("trip_guides").select("lang, content").eq("trip_id", tripId);
    if (error) {
      if (notSetUp(error.code)) return null;
      throw new Error(`Could not read the guide: ${error.message}`);
    }
    const out: Partial<Record<GuideLang, GuideText>> = {};
    for (const r of data ?? []) {
      const text = GuideText.safeParse(r.content);
      if (text.success) out[r.lang as GuideLang] = text.data;
    }
    return out;
  }
  async save(tripId: string, lang: GuideLang, text: GuideText) {
    const { error } = await this.db.from("trip_guides").upsert({ trip_id: tripId, lang, content: text, updated_at: new Date().toISOString() });
    if (error) throw new Error(notSetUp(error.code) ? GUIDE_NOT_SET_UP : `Could not save the guide: ${error.message}`);
  }
}
