import "server-only";
import type { Database, Json } from "@rm/db";
import type { SupabaseClient } from "@supabase/supabase-js";
import { rows } from "@/lib/api/route";
import type { SyncOrdersBody, SyncOrdersResult } from "../schema";

/**
 * Store a batch from a POS queue. Idempotent: orders already stored are
 * reported with inserted=false. Prices and permissions are decided in the
 * database (sync_orders), not here.
 */
export async function syncOrders(db: SupabaseClient<Database>, body: SyncOrdersBody): Promise<SyncOrdersResult> {
  const stored = rows(await db.rpc("sync_orders", { p_batch: body.orders as unknown as Json }));
  return { results: stored.map((r) => ({ order_id: r.order_id, inserted: r.inserted })) };
}
