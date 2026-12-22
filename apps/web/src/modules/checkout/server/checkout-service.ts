import "server-only";
import type { Database } from "@rm/db";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ApiError } from "@/lib/api/errors";
import { unwrap } from "@/lib/api/route";
import type { Checkout, DiscountBody, MoveBody, PaymentBody, PaymentResult, TaxInvoice, TaxInvoiceBody } from "../schema";

type Db = SupabaseClient<Database>;

/*
 * Bills and payments are written only by database functions, which check
 * permissions, lock rows and recompute totals from the lines. These services
 * adapt the API shapes to those functions.
 */

export async function getCheckout(db: Db, sessionId: string): Promise<Checkout> {
  const [res, party] = await Promise.all([
    db.rpc("session_checkout", { p_session: sessionId }),
    db.from("table_sessions").select("leftover_grams, buffet_packages(rules)").eq("id", sessionId).maybeSingle(),
  ]);
  const data = unwrap(res) as unknown as Omit<Checkout, "leftover" | "receiptPrinter"> | null;
  if (!data) throw ApiError.notFound("ไม่พบโต๊ะ");
  const receiptPrinter = unwrap(await db.rpc("branch_receipt_printer", { p_branch: data.session.branchId })) as Checkout["receiptPrinter"];
  const fee = Number((party.data?.buffet_packages?.rules as { leftover_fee_per_100g?: number } | null)?.leftover_fee_per_100g ?? 0);
  return { ...data, receiptPrinter, leftover: fee > 0 ? { feePer100g: fee, grams: party.data?.leftover_grams ?? 0 } : null };
}

/** Weighed leftovers (0 clears); the database rebuilds the unpaid bill. */
export async function setLeftover(db: Db, sessionId: string, grams: number) {
  return { id: unwrap(await db.rpc("set_leftover", { p_session: sessionId, p_grams: grams })) };
}

export async function prepareBill(db: Db, sessionId: string) {
  return { id: unwrap(await db.rpc("prepare_session_bill", { p_session: sessionId })) };
}

export async function reopenSession(db: Db, sessionId: string) {
  unwrap(await db.rpc("reopen_session", { p_session: sessionId }));
  return { id: sessionId };
}

export async function splitEvenly(db: Db, billId: string, parts: number) {
  return { ids: unwrap(await db.rpc("split_bill_evenly", { p_bill: billId, p_parts: parts })) };
}

export async function moveLines(db: Db, billId: string, body: MoveBody) {
  const moves = body.lines.map((l) => ({ line_id: l.lineId, qty: l.qty }));
  return { id: unwrap(await db.rpc("move_bill_lines", { p_bill: billId, p_moves: moves })) };
}

export async function mergeBills(db: Db, targetId: string, sourceId: string) {
  unwrap(await db.rpc("merge_bills", { p_target: targetId, p_source: sourceId }));
  return { id: targetId };
}

export async function setDiscount(db: Db, billId: string, body: DiscountBody) {
  unwrap(await db.rpc("set_bill_discount", { p_bill: billId, p_amount: body.amount, p_reason: body.reason ?? "" }));
  return { id: billId };
}

export async function recordPayment(db: Db, billId: string, body: PaymentBody): Promise<PaymentResult> {
  const result = unwrap(
    await db.rpc("record_payment", {
      p_id: body.id,
      p_bill: billId,
      p_method: body.method,
      p_amount: body.amount,
      p_reference: body.reference ?? undefined,
    }),
  );
  return result as unknown as PaymentResult;
}

export async function confirmPayment(db: Db, paymentId: string, accept: boolean): Promise<PaymentResult> {
  return unwrap(await db.rpc("confirm_payment", { p_payment: paymentId, p_accept: accept })) as unknown as PaymentResult;
}

/** Issue (or, if it exists, return) the bill's full tax invoice. */
export async function issueTaxInvoice(db: Db, billId: string, buyer: TaxInvoiceBody): Promise<TaxInvoice> {
  return unwrap(await db.rpc("issue_tax_invoice", { p_bill: billId, p_buyer: buyer })) as unknown as TaxInvoice;
}

/** The bill's issued tax invoice, for reprinting (RLS: bill.read at the branch). */
export async function getTaxInvoice(db: Db, billId: string): Promise<TaxInvoice> {
  const row = unwrap(await db.from("tax_invoices").select("*").eq("bill_id", billId).maybeSingle());
  if (!row) throw ApiError.notFound("บิลนี้ยังไม่มีใบกำกับภาษี");
  return row as unknown as TaxInvoice;
}
