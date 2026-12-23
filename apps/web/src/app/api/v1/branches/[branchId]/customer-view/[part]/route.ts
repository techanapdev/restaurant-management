import { route } from "@/lib/api/route";
import { PartParams, TableQuery } from "@/modules/customer-view/schema";
import { previewTable } from "@/modules/qr-order/server/qr-service";

/** GET /api/v1/branches/:id/customer-view/:part?tableId= — a table's ordering page as its customers see it. Read only. */
export const GET = route({ params: PartParams, query: TableQuery }, ({ supabase, params, query }) =>
  previewTable(supabase, params.branchId, query.tableId, params.part));
