import "server-only";
import { bearerToken } from "@rm/platform/rate-limit";
import { API_KEY, decodeCursor, encodeCursor } from "@rm/platform/webhooks";
import { ApiError } from "@/lib/api/errors";
import { unwrap } from "@/lib/api/route";
import { createAdminClient } from "@/lib/supabase/admin";
import { keyHash } from "@/lib/webhooks/key-hash";
import type { BillsQuery } from "../schema";

/*
 * Other systems have no account, so these run as service_role: the key is the only credential, and
 * the database functions find its shop and branch from the hash. Read-only, no customer data.
 */
function hashOf(headers: Headers): string {
  const key = bearerToken(headers.get("authorization"));
  if (!key || !API_KEY.test(key)) throw new ApiError(401, "unauthenticated", "ต้องส่ง Authorization: Bearer <API key>");
  return keyHash(key);
}

export const openShop = async (headers: Headers) => unwrap(await createAdminClient().rpc("api_shop", { p_hash: hashOf(headers) }));
export const openMenu = async (headers: Headers) => ({ items: unwrap(await createAdminClient().rpc("api_menu", { p_hash: hashOf(headers) })) });

export async function openBills(headers: Headers, { branch_id, since, until, cursor, limit }: BillsQuery) {
  const after = cursor === undefined ? null : decodeCursor(cursor);
  if (cursor !== undefined && !after) throw new ApiError(400, "bad_request", "cursor ไม่ถูกต้อง");
  // Null: no branch, end or cursor (the generated types leave nulls out).
  const none = null as unknown as string;
  const page = unwrap(await createAdminClient().rpc("api_bills", {
    p_hash: hashOf(headers), p_branch: branch_id ?? none, p_since: since, p_until: until ?? none, p_after_at: after?.at ?? none, p_after_id: after?.id ?? none, p_limit: limit,
  })) as unknown as { bills: unknown[]; next: { at: string; id: string } | null };
  return { bills: page.bills, next_cursor: page.next && encodeCursor(page.next) };
}
