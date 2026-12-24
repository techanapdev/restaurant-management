import "server-only";
import type { Database } from "@rm/db";
import { queueText } from "@rm/restaurant";
import type { SupabaseClient } from "@supabase/supabase-js";
import { assertBranchAccess } from "@/lib/api/access";
import { rows, unwrap } from "@/lib/api/route";
import type { PickupAction, PickupDisplay, PickupSettings, PickupState, PickupTicket } from "../schema";

type Db = SupabaseClient<Database>;

const COLUMNS = "order_id, number, state, created_at, called_at";
const HOURS = 3_600_000;
const RECENT = 5;

const toTicket = (t: { order_id: string; number: number; state: string; created_at: string; called_at: string | null }): PickupTicket => ({
  orderId: t.order_id, number: queueText(t.number), state: t.state as PickupState, createdAt: t.created_at, calledAt: t.called_at,
});

/** Open numbers, oldest first, then the last few handed over (to call one again). By time, not date: shops close after midnight. */
export async function getPickupQueue(db: Db, branchId: string): Promise<PickupTicket[]> {
  await assertBranchAccess(db, branchId, "order.read");
  const since = new Date(Date.now() - 12 * HOURS).toISOString();
  const all = () => db.from("pickup_tickets").select(COLUMNS).eq("branch_id", branchId).gte("created_at", since);
  const [open, done] = await Promise.all([
    all().in("state", ["preparing", "called"]).order("created_at").limit(200),
    all().eq("state", "collected").order("collected_at", { ascending: false }).limit(RECENT),
  ]);
  return [...rows(open), ...rows(done)].map(toTicket);
}

/** Null when the order has no number. */
export async function getPickupTicket(db: Db, orderId: string): Promise<PickupTicket | null> {
  const found = unwrap(await db.from("pickup_tickets").select(COLUMNS).eq("order_id", orderId).maybeSingle());
  return found && toTicket(found);
}

export async function pickupAction(db: Db, orderId: string, action: PickupAction) {
  return unwrap(await db.rpc("pickup_action", { p_order: orderId, p_action: action })) as unknown as { state: PickupState };
}

export async function getPickupSettings(db: Db, branchId: string): Promise<PickupSettings> {
  return unwrap(await db.rpc("branch_pickup", { p_branch: branchId })) as unknown as PickupSettings;
}

export async function setPickupSettings(db: Db, branchId: string, enabled: boolean): Promise<PickupSettings> {
  return unwrap(await db.rpc("set_branch_pickup", { p_branch: branchId, p_enabled: enabled })) as unknown as PickupSettings;
}

export async function replaceDisplayLink(db: Db, branchId: string): Promise<PickupSettings> {
  return unwrap(await db.rpc("rotate_pickup_display", { p_branch: branchId })) as unknown as PickupSettings;
}

export async function getPickupDisplay(db: Db, token: string): Promise<PickupDisplay> {
  return unwrap(await db.rpc("pickup_display", { p_token: token })) as unknown as PickupDisplay;
}
