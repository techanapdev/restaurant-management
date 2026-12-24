import "server-only";
import { confirmEmail, fromHeader, unsubscribeHeaders } from "@rm/platform/email";
import { rateLimitWait } from "@/lib/api/rate-limit";
import { unwrap } from "@/lib/api/route";
import { createAdminClient } from "@/lib/supabase/admin";
import { addressHash, confirmUrl, newToken, oneClickUrl, stopToken, stopUrl, tokenHash } from "./links";
import { emailSender } from "./sender";
import { emailShop } from "./shop";

/* A member asking for news by email, or stopping it. No address is put in a link, a log or an error. */
type Who = { p_tenant: string; p_line_user_id: string };

/** Send the confirmation link to the address in the member's profile (LINE has verified who they are). Answers why it can't, or null. */
export async function askForEmailNews(who: Who, privacyVersion: string): Promise<string | null> {
  const sender = emailSender();
  if (!sender) return "ร้านยังส่งข่าวทางอีเมลไม่ได้";
  const admin = createAdminClient();
  if (await rateLimitWait([{ bucket: "email_confirm_member", key: `${who.p_tenant}|${who.p_line_user_id}` }]) > 0) return "ขอลิงก์บ่อยเกินไป ลองใหม่พรุ่งนี้";
  const token = newToken();
  const { data, error } = await admin.rpc("line_email_news_on", { ...who, p_privacy_version: privacyVersion, p_confirm_hash: tokenHash(token) });
  if (error?.code === "P0001") return error.message;
  const to = unwrap({ data, error }) as unknown as { customerId: string; email: string } | null;
  if (!to) return null; // on already

  /** The link never left: forget the request, so they can ask again at once. */
  const undo = async (why: string) => {
    unwrap(await admin.rpc("line_email_news_off", who));
    return why;
  };
  if (await rateLimitWait([{ bucket: "email_confirm_address", key: addressHash(to.email) }]) > 0) return undo("ส่งลิงก์ไปที่อีเมลนี้หลายครั้งแล้ว ลองใหม่พรุ่งนี้");
  const shop = await emailShop(admin, who.p_tenant);
  const stop = stopToken(to.customerId, to.email);
  unwrap(await admin.rpc("save_email_links", { p_links: [{ hash: tokenHash(stop), customerId: to.customerId, addressHash: addressHash(to.email) }] as never }));
  const outcome = await sender.send({
    ...confirmEmail(shop, { confirm: confirmUrl(token), stop: stopUrl(stop) }), from: fromHeader(shop.name, sender.address), to: to.email,
    headers: unsubscribeHeaders(oneClickUrl(stop)), key: `confirm-${tokenHash(token)}`,
  });
  // No clear answer may still have arrived, so its link must keep working.
  return outcome.kind === "sent" || outcome.kind === "unknown" ? null : undo("ส่งอีเมลยืนยันไม่ได้ ตรวจอีเมลแล้วลองอีกครั้ง");
}

export async function stopEmailNews(who: Who) {
  unwrap(await createAdminClient().rpc("line_email_news_off", who));
}
