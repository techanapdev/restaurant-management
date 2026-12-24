import "server-only";
import type { Database } from "@rm/db";
import type { SupabaseClient } from "@supabase/supabase-js";
import { unwrap } from "@/lib/api/route";
import type { BillingBody, PartnerHome, PartnerIncome, ReceiptPage, ReceiptQuery, ReceivedBody } from "../schema";

type Db = SupabaseClient<Database>;

/* The database limits all of this to the partners the signed-in user belongs to. */

export async function getPartnerHome(db: Db): Promise<PartnerHome> {
  return unwrap(await db.rpc("partner_dashboard")) as unknown as PartnerHome;
}

export async function setBilling(db: Db, tenantId: string, b: BillingBody) {
  const { error } = await db.rpc("set_partner_billing", { p_tenant: tenantId, p_cycle: b.cycle, p_fee: b.fee, p_due: b.dueOn });
  if (error) throw error;
  return { tenantId };
}

/** The shop paid for this round; answers when the next one is due. */
export async function markReceived(db: Db, tenantId: string, b: ReceivedBody) {
  return { dueOn: unwrap(await db.rpc("partner_payment_received", { p_tenant: tenantId, p_due: b.dueOn, p_fee: b.fee })) };
}

export async function listReceipts(db: Db, partnerId: string, q: ReceiptQuery): Promise<ReceiptPage> {
  return unwrap(await db.rpc("partner_receipt_list", { p_partner: partnerId, p_tenant: q.shop, p_page: q.page, p_size: q.size })) as unknown as ReceiptPage;
}

export async function getIncome(db: Db, partnerId: string, shop?: string): Promise<PartnerIncome> {
  return unwrap(await db.rpc("partner_income", { p_partner: partnerId, p_tenant: shop })) as unknown as PartnerIncome;
}

export async function cancelReceipt(db: Db, receiptId: string, reason: string) {
  const { error } = await db.rpc("cancel_partner_receipt", { p_receipt: receiptId, p_reason: reason });
  if (error) throw error;
  return { id: receiptId };
}
