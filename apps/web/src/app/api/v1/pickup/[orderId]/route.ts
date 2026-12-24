import { route } from "@/lib/api/route";
import { OrderParams, PickupActionBody } from "@/modules/pickup/schema";
import { getPickupTicket, pickupAction } from "@/modules/pickup/server/pickup-service";

/** GET /api/v1/pickup/:orderId — a counter order's queue number, null when it has none. */
export const GET = route({ params: OrderParams }, ({ supabase, params }) => getPickupTicket(supabase, params.orderId));

/** POST /api/v1/pickup/:orderId — call the number (again), or hand the order over (order.write or kitchen.update). */
export const POST = route({ params: OrderParams, body: PickupActionBody }, ({ supabase, params, body }) => pickupAction(supabase, params.orderId, body.action));
