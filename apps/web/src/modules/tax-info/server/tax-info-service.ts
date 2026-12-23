import "server-only";
import type { Database, Json } from "@rm/db";
import type { SupabaseClient } from "@supabase/supabase-js";
import { unwrap } from "@/lib/api/route";
import type { TaxInfo, TaxInfoBody } from "../schema";

type Db = SupabaseClient<Database>;

/** The shop's tax details and what is missing (tenant.update or settings.manage). */
export async function getTaxInfo(db: Db, tenantId: string): Promise<TaxInfo> {
  return unwrap(await db.rpc("tax_info", { p_tenant: tenantId })) as unknown as TaxInfo;
}

/** Save them (tenant.update). The database refuses a VAT change while bills are open. */
export async function saveTaxInfo(db: Db, tenantId: string, body: TaxInfoBody): Promise<TaxInfo> {
  return unwrap(await db.rpc("set_tax_info", { p_tenant: tenantId, p_info: body as unknown as Json })) as unknown as TaxInfo;
}
