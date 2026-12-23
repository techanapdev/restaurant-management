import { route } from "@/lib/api/route";
import { CustomerParams } from "@/modules/promotions/schema";
import { memberReferralCode } from "@/modules/promotions/server/promotions-service";

/** POST /api/v1/customers/:customerId/referral-code — the member's code to share, made on first ask (member.read). */
export const POST = route({ params: CustomerParams }, ({ supabase, params }) => memberReferralCode(supabase, params.customerId));
