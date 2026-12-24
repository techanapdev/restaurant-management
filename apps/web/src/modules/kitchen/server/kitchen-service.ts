import "server-only";
import type { Database } from "@rm/db";
import { queueText } from "@rm/restaurant";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ApiError } from "@/lib/api/errors";
import { rows, unwrap } from "@/lib/api/route";
import { ACTIVE_STATUSES, type KitchenItem, type UpdateItemBody } from "../schema";

type Db = SupabaseClient<Database>;

/** Items the kitchen still has to make or hand over, oldest first. */
export async function listKitchenItems(db: Db, branchId: string, station?: string): Promise<KitchenItem[]> {
  let q = db
    .from("order_items")
    .select("id, name, qty, note, station_key, status, status_at, created_at, order:orders!inner(id, channel, note, session:table_sessions(label), pickup:pickup_tickets(number, state))")
    .eq("branch_id", branchId)
    .in("status", [...ACTIVE_STATUSES])
    .order("created_at")
    .limit(300);
  if (station) q = q.eq("station_key", station);

  return rows(await q).map((row) => ({
    id: row.id,
    name: row.name,
    qty: row.qty,
    note: row.note,
    stationKey: row.station_key,
    status: row.status as KitchenItem["status"],
    statusAt: row.status_at,
    createdAt: row.created_at,
    order: {
      id: row.order.id,
      channel: row.order.channel,
      note: row.order.note,
      table: row.order.session?.label ?? null,
      pickup: row.order.pickup
        .filter((p) => p.state !== "collected")
        .map((p) => ({ number: queueText(p.number), called: p.state === "called" }))[0] ?? null,
    },
  }));
}

/** Move an item along the kitchen lifecycle. The database enforces allowed transitions and void permission. */
export async function updateItemStatus(db: Db, itemId: string, body: UpdateItemBody) {
  if (body.status === "voided" && !body.voidReason) {
    throw new ApiError(400, "bad_request", "ต้องระบุเหตุผลการยกเลิก");
  }
  const row = unwrap(
    await db
      .from("order_items")
      .update({ status: body.status, void_reason: body.status === "voided" ? body.voidReason : undefined })
      .eq("id", itemId)
      .select("id, status, status_at")
      .maybeSingle(),
  );
  if (!row) throw ApiError.notFound("ไม่พบรายการ หรือไม่มีสิทธิ์");
  return { id: row.id, status: row.status, statusAt: row.status_at };
}
