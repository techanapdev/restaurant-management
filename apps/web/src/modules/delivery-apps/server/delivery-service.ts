import "server-only";
import type { Database } from "@rm/db";
import { deliveryRates, type DeliveryRates } from "@rm/restaurant";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ApiError } from "@/lib/api/errors";
import { unwrap } from "@/lib/api/route";
import type { DeliveryAppSales, DeliveryAppsBody, DeliveryReportQuery } from "../schema";

type Db = SupabaseClient<Database>;

export async function getDeliveryRates(db: Db, branchId: string): Promise<DeliveryRates> {
  const branch = unwrap(await db.from("branches").select("settings").eq("id", branchId).maybeSingle());
  if (!branch) throw ApiError.notFound("ไม่พบสาขา");
  return deliveryRates(branch.settings);
}

/** Which apps the POS offers and their commission; the database checks branch.settings and the plan. */
export async function setDeliveryApps(db: Db, branchId: string, body: DeliveryAppsBody) {
  const { error } = await db.rpc("set_delivery_apps", { p_branch: branchId, p_rates: body.rates });
  if (error) throw error;
  return body;
}

export async function getDeliveryReport(db: Db, branchId: string, { from, to }: DeliveryReportQuery): Promise<DeliveryAppSales[]> {
  return unwrap(await db.rpc("delivery_report", { p_branch: branchId, p_from: from, p_to: to })) as unknown as DeliveryAppSales[];
}
