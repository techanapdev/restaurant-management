import { publicRoute } from "@/lib/api/route";
import { PinLoginBody } from "@/modules/pos-access/schema";
import { pinLogin } from "@/modules/pos-access/server/pos-access-service";

/**
 * POST /api/v1/pos-login — PIN sign-in. Works only from a device registered to
 * the branch (httpOnly cookie); wrong PINs count toward a 5-minute lockout.
 */
export const POST = publicRoute({ body: PinLoginBody }, ({ supabase, body }) => pinLogin(supabase, body));
