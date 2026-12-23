import "server-only";
import type { Database } from "@rm/db";
import type { SupabaseClient } from "@supabase/supabase-js";
import { unwrap } from "@/lib/api/route";
import { PAGE_SIZE, type RequestStatus } from "../constants";
import type { RequestDetail, RequestPage, RequestSearch } from "../schema";

type Db = SupabaseClient<Database>;

/** One page of requests this user may handle, with the number in each status for the same search. */
export async function listRequests(db: Db, { status, q, page }: RequestSearch): Promise<RequestPage> {
  return unwrap(await db.rpc("request_list", { p_status: status, p_search: q, p_page: page, p_size: PAGE_SIZE })) as unknown as RequestPage;
}

/** Null when there is no such request, or it is someone else's to handle. */
export async function getRequest(db: Db, id: string): Promise<RequestDetail | null> {
  const res = await db.rpc("request_detail", { p_request: id });
  if (res.error?.code === "PT404") return null;
  return unwrap(res) as unknown as RequestDetail;
}

/** Move it along; the first person to do so takes it, and a shop is told. */
export async function setRequestStatus(db: Db, id: string, status: RequestStatus) {
  const { error } = await db.rpc("set_sales_lead_status", { p_lead: id, p_status: status });
  if (error) throw error;
  return { status };
}

export async function takeRequest(db: Db, id: string) {
  const { error } = await db.rpc("take_request", { p_request: id });
  if (error) throw error;
  return { id };
}
