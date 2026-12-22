import { publicRoute } from "@/lib/api/route";
import { QrParams } from "@/modules/qr-order/schema";
import { getQrMenu } from "@/modules/qr-order/server/qr-service";

/** GET /api/v1/qr/:token/menu — public: the table's menu and whether ordering is open. */
export const GET = publicRoute({ params: QrParams }, ({ supabase, params }) => getQrMenu(supabase, params.token));
