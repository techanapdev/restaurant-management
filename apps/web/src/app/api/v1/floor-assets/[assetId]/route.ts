import { route } from "@/lib/api/route";
import { AssetBody, AssetParams } from "@/modules/floor/schema";
import { deleteAsset, updateAsset } from "@/modules/floor/server/floor-service";

/** PUT /api/v1/floor-assets/:assetId — change it everywhere it is used. */
export const PUT = route({ params: AssetParams, body: AssetBody }, ({ supabase, params, body }) =>
  updateAsset(supabase, params.assetId, body),
);

/** DELETE /api/v1/floor-assets/:assetId — take it out of the library. */
export const DELETE = route({ params: AssetParams }, ({ supabase, params }) => deleteAsset(supabase, params.assetId));
