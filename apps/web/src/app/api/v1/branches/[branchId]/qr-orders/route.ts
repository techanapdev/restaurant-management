import { route } from "@/lib/api/route";
import { BranchParams } from "@/modules/table-qr/schema";
import { listWaitingOrders } from "@/modules/table-qr/server/table-qr-service";

/** GET /api/v1/branches/:branchId/qr-orders — QR orders waiting for staff (empty for those who cannot take orders). */
export const GET = route({ params: BranchParams }, ({ supabase, params }) => listWaitingOrders(supabase, params.branchId));
