import { route } from "@/lib/api/route";
import { TableParams } from "@/modules/floor/schema";
import { deleteTable } from "@/modules/floor/server/floor-service";

/** DELETE /api/v1/dining-tables/:tableId — the shop no longer has this table (refused while seated or booked). */
export const DELETE = route({ params: TableParams }, ({ supabase, params }) => deleteTable(supabase, params.tableId));
