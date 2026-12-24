import "server-only";
import type { EmailShop } from "@rm/platform/email";
import { resolveTheme } from "@rm/platform/tenancy";
import { ApiError } from "@/lib/api/errors";
import { unwrap } from "@/lib/api/route";
import type { createAdminClient } from "@/lib/supabase/admin";

/** How a shop's emails look and who they are from. */
export async function emailShop(admin: ReturnType<typeof createAdminClient>, tenantId: string): Promise<EmailShop> {
  const shop = unwrap(await admin.from("tenants").select("name, legal_name, theme").eq("id", tenantId).maybeSingle());
  if (!shop) throw ApiError.notFound("ไม่พบร้าน");
  return { name: shop.name, legalName: shop.legal_name, color: resolveTheme(shop.theme).primary };
}
