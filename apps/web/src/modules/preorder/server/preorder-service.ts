import "server-only";
import type { Database, Json } from "@rm/db";
import type { SupabaseClient } from "@supabase/supabase-js";
import { assertBranchAccess } from "@/lib/api/access";
import { unwrap } from "@/lib/api/route";
import { DEFAULT_SETTINGS, type PreorderSettings } from "../constants";
import type { DecideBody, StaffPreorder } from "../schema";

type Db = SupabaseClient<Database>;

export async function getSettings(db: Db, branchId: string): Promise<PreorderSettings> {
  await assertBranchAccess(db, branchId, "branch.settings");
  const s = unwrap(await db.from("preorder_settings").select("*").eq("branch_id", branchId).maybeSingle());
  if (!s) return DEFAULT_SETTINGS;
  return {
    pickup: s.pickup, delivery: s.delivery, openTime: s.open_time.slice(0, 5), lastTime: s.last_time.slice(0, 5), days: s.days,
    slotMinutes: s.slot_minutes as PreorderSettings["slotMinutes"], leadMinutes: s.lead_minutes, maxDaysAhead: s.max_days_ahead, maxPerSlot: s.max_per_slot,
    deliveryFee: Number(s.delivery_fee), deliveryMin: Number(s.delivery_min), deliveryArea: s.delivery_area, note: s.note,
  };
}

export async function saveSettings(db: Db, branchId: string, body: PreorderSettings) {
  unwrap(await db.rpc("save_preorder_settings", { p_branch: branchId, p_settings: body as unknown as Json }));
  return { saved: true };
}

/** Orders ahead that still need something, soonest first (order.write; checked in the database). */
export async function listPreorders(db: Db, branchId: string): Promise<StaffPreorder[]> {
  return unwrap(await db.rpc("branch_preorders", { p_branch: branchId })) as unknown as StaffPreorder[];
}

export async function decide(db: Db, preorderId: string, { action, reason }: DecideBody) {
  return { status: unwrap(await db.rpc("decide_preorder", { p_preorder: preorderId, p_action: action, p_reason: reason ?? undefined })) };
}
