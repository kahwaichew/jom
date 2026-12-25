import "server-only";
import { isSupabaseEnabled, supabaseEnv } from "@/lib/supabase/env";
import { createSystemClient } from "@/lib/supabase/server";
import { memoryTripRepository } from "@/lib/store/trips";
import { memorySavedStore } from "@/lib/saved/store";
import { memoryGroupStore, memoryPublicPlanStore } from "@/lib/store";

/**
 * Deletes a traveller and everything they own. In Supabase, removing the auth
 * user cascades to trips, their public copies, likes and comments,
 * group memberships and names, saved places, imports
 * and usage (see migrations);
 * feedback and booking clicks are kept with the user id cleared.
 */
export async function deleteAccountData(userId: string): Promise<void> {
  if (!isSupabaseEnabled()) {
    const trips = memoryTripRepository();
    for (const t of await trips.listByOwner(userId)) await trips.delete(t.id);
    const saved = memorySavedStore();
    for (const s of await saved.list(userId)) await saved.remove(userId, s.id);
    memoryGroupStore().forgetUser(userId);
    memoryPublicPlanStore().forgetUser(userId);
    return;
  }
  if (!supabaseEnv().secretKey) throw new Error("SUPABASE_SECRET_KEY is required to delete accounts");
  const { error } = await createSystemClient().auth.admin.deleteUser(userId);
  if (error) throw new Error(error.message);
}
