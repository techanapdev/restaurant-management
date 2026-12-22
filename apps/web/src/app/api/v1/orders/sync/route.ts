import { route } from "@/lib/api/route";
import { SyncOrdersBody } from "@/modules/orders/schema";
import { syncOrders } from "@/modules/orders/server/order-service";

/** POST /api/v1/orders/sync — idempotent upload of queued POS orders. */
export const POST = route({ body: SyncOrdersBody, maxBodyBytes: 1024 * 1024 }, ({ supabase, body }) =>
  syncOrders(supabase, body),
);
