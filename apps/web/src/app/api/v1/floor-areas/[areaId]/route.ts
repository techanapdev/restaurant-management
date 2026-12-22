import { route } from "@/lib/api/route";
import { AreaParams, SaveAreaBody } from "@/modules/floor/schema";
import { deleteArea, saveArea } from "@/modules/floor/server/floor-service";

/** PUT /api/v1/floor-areas/:areaId — save the whole drawing (409 if someone saved first). */
export const PUT = route({ params: AreaParams, body: SaveAreaBody }, ({ supabase, params, body }) =>
  saveArea(supabase, params.areaId, body),
);

/** DELETE /api/v1/floor-areas/:areaId — remove the area; its tables become "not placed". */
export const DELETE = route({ params: AreaParams }, ({ supabase, params }) => deleteArea(supabase, params.areaId));
