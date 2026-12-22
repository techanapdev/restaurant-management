import { route } from "@/lib/api/route";
import { TableParams } from "@/modules/floor/schema";
import { rotateTableQr } from "@/modules/floor/server/floor-service";

/** POST /api/v1/dining-tables/:tableId/rotate-qr — issue a new QR code; old stickers stop working. */
export const POST = route({ params: TableParams }, ({ supabase, params }) => rotateTableQr(supabase, params.tableId));
