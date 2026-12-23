import "server-only";
import { unwrap } from "@/lib/api/route";
import { verifyLineCustomer } from "@/lib/line/api";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * A customer opened the shop's LIFF app: verify their LINE ID token with LINE,
 * then record them (name and LINE picture link) as the brand's customer.
 */
export async function loginWithLine(tenantId: string, idToken: string) {
  const admin = createAdminClient();
  const profile = await verifyLineCustomer(admin, tenantId, idToken);
  const saved = unwrap(
    await admin.rpc("upsert_line_customer", {
      p_tenant: tenantId,
      p_line_user_id: profile.userId,
      p_name: profile.name ?? "",
      p_picture_url: profile.pictureUrl ?? undefined,
    }),
  ) as unknown as { id: string };
  return { customerId: saved.id, name: profile.name, pictureUrl: profile.pictureUrl };
}
