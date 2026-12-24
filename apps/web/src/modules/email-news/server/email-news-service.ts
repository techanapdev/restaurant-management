import "server-only";
import { stopFromEvent } from "@rm/platform/email";
import { ApiError } from "@/lib/api/errors";
import { unwrap } from "@/lib/api/route";
import { addressHash, tokenHash } from "@/lib/email/links";
import { createAdminClient } from "@/lib/supabase/admin";
import { EmailToken } from "../schema";

/*
 * The links in emails, and the provider's webhook. Whoever holds a link may use it; it carries a random or
 * derived token and the database knows only its hash.
 */

/** The shop a link belongs to; null when it expired, is incomplete or is not ours. */
export async function linkShop(token: string): Promise<string | null> {
  if (!EmailToken.safeParse(token).success) return null;
  return unwrap(await createAdminClient().rpc("email_link_shop", { p_hash: tokenHash(token) }));
}

export async function confirmAddress(token: string) {
  if (!unwrap(await createAdminClient().rpc("confirm_member_email", { p_hash: tokenHash(token) }))) {
    throw new ApiError(422, "rule_violation", "ลิงก์นี้หมดอายุหรือถูกแทนด้วยลิงก์ใหม่แล้ว เปิดหน้าสมาชิกแล้วขอลิงก์อีกครั้ง");
  }
  return { confirmed: true };
}

export async function unsubscribe(token: string) {
  const { error } = await createAdminClient().rpc("unsubscribe_member_email", { p_hash: tokenHash(token) });
  if (error) throw error;
  return { stopped: true as const };
}

/** A verified event from the provider: stop sending to addresses that bounced for good or complained. */
export async function handleEmailEvent(event: unknown) {
  const stop = stopFromEvent(event);
  if (!stop) return;
  const { error } = await createAdminClient().rpc("stop_email", {
    p_address_hashes: stop.addresses.map(addressHash), p_reason: stop.reason, p_send: stop.sendId ?? undefined,
  });
  if (error) throw error;
}
