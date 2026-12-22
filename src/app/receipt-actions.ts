"use server";

import { type ScannedReceipt, MAX_RECEIPT_PHOTOS, toScanned } from "@/lib/bills/receipt";
import { BILL_MESSAGES } from "@/lib/bills/types";
import type { PostImage } from "@/lib/llm/post-reader";
import { getReceiptReader } from "@/lib/llm/receipt-reader";
import { reportError } from "@/lib/observability/report";
import { canScanReceipts, QuotaExceededError } from "@/lib/quota/quota";
import { IMAGE_TYPES, MAX_IMAGE_BYTES } from "@/lib/saved/types";
import { currentUserId } from "@/lib/session/user";
import { groupStore, requestStores, systemStores } from "@/lib/store";

type Result = { ok: true; receipt: ScannedReceipt } | { ok: false; error: string };

/**
 * Reads a receipt's items for the split form. Uses 1 AI edit, after the cost
 * sheet; given back when nothing could be read. Paid accounts and testers only
 * (ADR 0029). Photos are read once and never stored, and nothing is saved to
 * the bill until the traveller checks the split and taps Save.
 */
export async function scanReceipt(tripId: string, form: FormData): Promise<Result> {
  const userId = await currentUserId();
  if (!userId) return { ok: false, error: "Please sign in again." };
  if (!(await (await groupStore()).roleOf(tripId, userId))) return { ok: false, error: BILL_MESSAGES.not_a_member };
  const reader = getReceiptReader();
  if (!reader) return { ok: false, error: "Scanning needs Claude, which isn't connected right now." };
  const { quota } = await requestStores();
  if (!canScanReceipts((await quota.snapshot(userId)).tier) && reader.name !== "demo") return { ok: false, error: "Receipt scanning is part of Jom Plus, which isn't open yet." };

  const files = form.getAll("photos").filter((f): f is File => f instanceof File && f.size > 0);
  if (files.length === 0 || files.length > MAX_RECEIPT_PHOTOS) return { ok: false, error: `Add 1 to ${MAX_RECEIPT_PHOTOS} photos of the receipt.` };
  if (files.some((f) => !(IMAGE_TYPES as readonly string[]).includes(f.type))) return { ok: false, error: "Use a JPG, PNG or WebP photo." };
  if (files.some((f) => f.size > MAX_IMAGE_BYTES)) return { ok: false, error: "That photo is over 5 MB. Try a smaller one." };

  const ref = `receipt-${crypto.randomUUID()}`;
  try {
    await quota.reserve(userId, "scan_receipt", ref);
  } catch (e) {
    if (e instanceof QuotaExceededError) return { ok: false, error: "You have no AI edits left this month." };
    reportError(e, { area: "receipt-reserve" });
    return { ok: false, error: "That didn't go through. Please try again." };
  }
  const system = systemStores().quota;
  const giveBack = () => system.refund(userId, ref).catch((e: Error) => console.error("[receipt] refund failed", e.message));
  try {
    const images: PostImage[] = await Promise.all(files.map(async (f) => ({ mediaType: f.type as PostImage["mediaType"], base64: Buffer.from(await f.arrayBuffer()).toString("base64") })));
    const { output, usage } = await reader.read(images);
    await system.record(userId, ref, usage).catch((e: Error) => console.error("[receipt] usage log failed", e.message));
    if (!output.isReceipt || output.items.length === 0) {
      await giveBack();
      return { ok: false, error: "Jom couldn't read any items. Try a flat, well-lit photo with the prices in view. This scan wasn't counted." };
    }
    return { ok: true, receipt: toScanned(output) };
  } catch (e) {
    await giveBack();
    console.error("[receipt]", e instanceof Error ? e.message : e);
    reportError(e, { area: "receipt-read" });
    return { ok: false, error: "Jom couldn't read that receipt just now. Please try again. This scan wasn't counted." };
  }
}
