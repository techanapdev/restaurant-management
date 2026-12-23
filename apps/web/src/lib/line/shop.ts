import "server-only";
import type { ShopLook } from "@rm/platform/line";
import { resolveTheme } from "@rm/platform/tenancy";
import { ApiError } from "@/lib/api/errors";
import { unwrap } from "@/lib/api/route";
import { menuImageUrl } from "@/lib/images/urls";
import type { createAdminClient } from "@/lib/supabase/admin";

/** What sending as a shop's LINE OA needs: its token (service role only) and how its cards look. */
export async function lineSender(admin: ReturnType<typeof createAdminClient>, tenantId: string): Promise<{ token: string | null; look: ShopLook }> {
  const [token, tenant] = await Promise.all([
    admin.rpc("line_message_token", { p_tenant: tenantId }),
    admin.from("tenants").select("name, theme, logo_path").eq("id", tenantId).maybeSingle(),
  ]);
  const shop = unwrap(tenant);
  if (!shop) throw ApiError.notFound("ไม่พบร้าน");
  return {
    token: unwrap(token),
    look: { shopName: shop.name, logoUrl: shop.logo_path && menuImageUrl(shop.logo_path), color: resolveTheme(shop.theme).primary },
  };
}
