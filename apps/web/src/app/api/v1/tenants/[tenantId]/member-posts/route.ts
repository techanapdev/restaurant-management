import { route } from "@/lib/api/route";
import { PostBody, TenantParams } from "@/modules/member-area/schema";
import { createPost } from "@/modules/member-area/server/member-area-service";

/** POST /api/v1/tenants/:tenantId/member-posts — news, a new dish or a perk on the member page (promo.manage). */
export const POST = route({ params: TenantParams, body: PostBody }, ({ supabase, params, body }) => createPost(supabase, params.tenantId, body));
