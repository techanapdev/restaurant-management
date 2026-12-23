import { route } from "@/lib/api/route";
import { CustomerParams } from "@/modules/promotions/schema";
import { memberCoupons } from "@/modules/promotions/server/promotions-service";

/** GET /api/v1/customers/:customerId/coupons — the member's unused coupons (member.read). */
export const GET = route({ params: CustomerParams }, ({ supabase, params }) => memberCoupons(supabase, params.customerId));
