import "server-only";
import type { Database } from "@rm/db";
import { MONEY_EVENTS } from "@rm/restaurant";
import type { SupabaseClient } from "@supabase/supabase-js";
import { unwrap } from "@/lib/api/route";
import { PAGE_SIZE, type HistoryType } from "../constants";
import type { HistoryFilter, HistoryPage, HistoryQuery, HistorySummary } from "../schema";

type Db = SupabaseClient<Database>;

/** Undefined = every kind, including ones added to the database later. */
const eventsOf = (type: HistoryType): string[] | undefined => (type === "all" ? undefined : type === "money" ? MONEY_EVENTS : [type]);

export async function getHistoryPage(db: Db, tenantId: string, q: HistoryQuery): Promise<HistoryPage> {
  return unwrap(await db.rpc("edit_history", {
    p_tenant: tenantId, p_from: q.from, p_to: q.to, p_branch: q.branch, p_person: q.person,
    p_events: eventsOf(q.type), p_before: q.before, p_size: PAGE_SIZE,
  })) as unknown as HistoryPage;
}

/** Cancelled bills and items for the same dates, branch and person, whatever type the list shows. */
export async function getHistorySummary(db: Db, tenantId: string, f: HistoryFilter): Promise<HistorySummary> {
  return unwrap(await db.rpc("edit_history_summary", {
    p_tenant: tenantId, p_from: f.from, p_to: f.to, p_branch: f.branch, p_person: f.person,
  })) as unknown as HistorySummary;
}
