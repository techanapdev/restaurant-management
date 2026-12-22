import "server-only";
import { LINE_VERIFY_URL, profileFromVerifiedToken } from "@rm/platform/line";
import { ApiError } from "@/lib/api/errors";
import { unwrap } from "@/lib/api/route";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * A customer opened the shop's LIFF app: verify their LINE ID token with LINE,
 * then record them (name and LINE picture link) as the brand's customer.
 * Nothing from the token is trusted until LINE has verified it for this
 * shop's own LINE Login channel.
 */
export async function loginWithLine(tenantId: string, idToken: string) {
  const admin = createAdminClient();
  const tenant = unwrap(
    await admin.from("tenants").select("id, line_login_channel_id, status").eq("id", tenantId).maybeSingle(),
  );
  if (!tenant?.line_login_channel_id) throw ApiError.notFound("ร้านนี้ยังไม่ได้เชื่อม LINE");
  // A suspended or closed shop takes no new members.
  if (tenant.status !== "active" && tenant.status !== "trial") throw ApiError.notFound("ร้านนี้ไม่ได้เปิดรับสมาชิกตอนนี้");

  const res = await fetch(LINE_VERIFY_URL, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ id_token: idToken, client_id: tenant.line_login_channel_id }),
    signal: AbortSignal.timeout(5000),
  }).catch(() => null);
  if (!res) throw new ApiError(502, "internal_error", "ติดต่อ LINE ไม่ได้ ลองอีกครั้ง");
  if (!res.ok) throw new ApiError(401, "unauthenticated", "ยืนยันตัวตนกับ LINE ไม่สำเร็จ");

  const profile = profileFromVerifiedToken(await res.json(), {
    channelId: tenant.line_login_channel_id,
    nowSeconds: Math.floor(Date.now() / 1000),
  });
  if (!profile) throw new ApiError(401, "unauthenticated", "ยืนยันตัวตนกับ LINE ไม่สำเร็จ");

  const saved = unwrap(
    await admin.rpc("upsert_line_customer", {
      p_tenant: tenant.id,
      p_line_user_id: profile.userId,
      p_name: profile.name ?? "",
      p_picture_url: profile.pictureUrl ?? undefined,
    }),
  ) as unknown as { id: string };
  return { customerId: saved.id, name: profile.name, pictureUrl: profile.pictureUrl };
}
