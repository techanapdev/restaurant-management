import { route } from "@/lib/api/route";
import { PictureBody, TenantParams } from "@/modules/branding/schema";
import { savePicture } from "@/modules/branding/server/branding-service";

/** PUT /api/v1/tenants/:tenantId/cover — attach an uploaded cover picture for the customer pages, or remove it (owner). */
export const PUT = route({ params: TenantParams, body: PictureBody }, ({ supabase, params, body }) => savePicture(supabase, params.tenantId, "cover", body.path));
