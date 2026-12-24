import { route } from "@/lib/api/route";
import { DecideBody, PreorderParams } from "@/modules/preorder/schema";
import { decide } from "@/modules/preorder/server/preorder-service";

/** POST /api/v1/preorders/:preorderId — take an order ahead, send it to the kitchen, or refuse it (order.write). */
export const POST = route({ params: PreorderParams, body: DecideBody }, ({ supabase, params, body }) => decide(supabase, params.preorderId, body));
