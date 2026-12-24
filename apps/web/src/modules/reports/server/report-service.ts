import "server-only";
import type { Database } from "@rm/db";
import type { SupabaseClient } from "@supabase/supabase-js";
import { unwrap } from "@/lib/api/route";
import type { DaysQuery, DishSales, OrderLinesPage, OrderLinesQuery } from "../schema";

type Db = SupabaseClient<Database>;

/** Dishes on paid bills with their recipe cost; the database checks report.read and the plan. */
export async function getMenuProfit(db: Db, branchId: string, { from, to }: DaysQuery): Promise<DishSales[]> {
  return unwrap(await db.rpc("menu_profit", { p_branch: branchId, p_from: from, p_to: to })) as unknown as DishSales[];
}

/** Order lines over at most 31 days, a page at a time; the database checks report.read. */
export async function getOrderLines(db: Db, branchId: string, { from, to, at, id }: OrderLinesQuery): Promise<OrderLinesPage> {
  return unwrap(await db.rpc("order_lines", { p_branch: branchId, p_from: from, p_to: to, p_after_at: at, p_after_id: id })) as unknown as OrderLinesPage;
}
