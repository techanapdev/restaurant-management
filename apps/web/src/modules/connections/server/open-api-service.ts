import "server-only";
import { ACCESS_TOKEN } from "@rm/platform/oauth";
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
export function hashOf(headers: Headers): string {
  const key = bearerToken(headers.get("authorization"));
  if (!key || !API_KEY.test(key)) throw new ApiError(401, "unauthenticated", "ต้องส่ง Authorization: Bearer <API key>");
  return keyHash(key);
}

/** /api/mcp also takes the token of an app the owner let in by signing in. */
export function mcpHashOf(headers: Headers): string {
  const token = bearerToken(headers.get("authorization"));
  return token && ACCESS_TOKEN.test(token) ? keyHash(token) : hashOf(headers);
}

type OpenRpc = "api_shop" | "api_menu" | "api_sales" | "api_dishes" | "api_promotions" | "mcp_shop" | "api_returning" | "api_visits" | "api_dish_costs" | "api_market" | "api_setup" | "propose_shop_setup" | "propose_ai_change" | "apply_ai_change" | "undo_ai_change" | "recent_ai_changes";

/** Call one of the functions that take a key's hash; it decides what the key may see. */
export async function openRpc<T>(fn: OpenRpc, args: Record<string, string | object | null>): Promise<T> {
  // The generated types leave out that a branch may be null (every branch).
  return unwrap(await createAdminClient().rpc(fn, args as never)) as unknown as T;
}

export const openShop = async (headers: Headers) => openRpc<unknown>("api_shop", { p_hash: hashOf(headers) });
export const openMenu = async (headers: Headers) => ({ items: await openRpc<unknown[]>("api_menu", { p_hash: hashOf(headers) }) });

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
