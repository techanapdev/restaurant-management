import { route } from "@/lib/api/route";
import { BuffetPackageBody, PackageParams } from "@/modules/buffet/schema";
import { updateBuffetPackage } from "@/modules/buffet/server/buffet-service";

/** PUT /api/v1/buffet-packages/:packageId — prices, rules and included items (menu.write). */
export const PUT = route({ params: PackageParams, body: BuffetPackageBody }, ({ supabase, params, body }) =>
  updateBuffetPackage(supabase, params.packageId, body),
);
