import { route } from "@/lib/api/route";
import { PictureBody, TenantParams } from "@/modules/branding/schema";
import { savePicture } from "@/modules/branding/server/branding-service";

/** PUT /api/v1/tenants/:tenantId/logo — attach an uploaded shop logo, or remove it (owner). */
export const PUT = route({ params: TenantParams, body: PictureBody }, ({ supabase, params, body }) => savePicture(supabase, params.tenantId, "logo", body.path));
