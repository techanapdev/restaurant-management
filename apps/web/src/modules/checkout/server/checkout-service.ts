import "server-only";
import type { Database } from "@rm/db";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ApiError } from "@/lib/api/errors";
import { unwrap } from "@/lib/api/route";
import { acceptedPaymentMethods } from "../payment-methods";
import type { Checkout, CreditNote, CreditNoteBody, CreditNotes, DayBill, DiscountBody, MoveBody, PaymentBody, PaymentResult, ScanResult, TaxInvoice, TaxInvoiceBody, VoidBody } from "../schema";

type Db = SupabaseClient<Database>;

type BillExtras = "presetId" | "member" | "pointsRedeemed" | "pointsDiscount" | "pointsEarned" | "promotion";
const NO_EXTRAS: Pick<Checkout["bills"][number], BillExtras> = {
  presetId: null, member: null, pointsRedeemed: 0, pointsDiscount: 0, pointsEarned: 0, promotion: null,
};

/** Presets, the points program, and each bill's preset / member / points (RLS reads). */
async function discountsAndMembers(db: Db, sessionId: string, branchId: string) {
  const branch = unwrap(await db.from("branches").select("tenant_id, settings").eq("id", branchId).maybeSingle());
  if (!branch) throw ApiError.notFound("ไม่พบสาขา");
  const [bills, presets, program, referral, entered, brand] = await Promise.all([
    db.from("bills")
      .select(`id, discount_preset_id, points_redeemed, points_discount, points_earned, promotion_discount, referrer_id,
               customers!bills_customer_id_tenant_id_fkey(id, display_name, phone, points),
               promotions(name), promotion_codes(code)`)
      .eq("session_id", sessionId),
    db.from("discount_presets").select("id, name, kind, value").eq("tenant_id", branch.tenant_id).eq("active", true)
      .order("sort").order("name"),
    db.from("loyalty_programs").select("baht_per_point, point_value, min_redeem").eq("tenant_id", branch.tenant_id)
      .eq("enabled", true).maybeSingle(),
    db.from("referral_programs").select("enabled").eq("tenant_id", branch.tenant_id).eq("enabled", true).maybeSingle(),
    db.from("session_promo_codes").select("code").eq("session_id", sessionId).maybeSingle(),
    db.from("tenants").select("line_login_channel_id, vat_registered").eq("id", branch.tenant_id).maybeSingle(),
  ]);
  const members = [...new Set((unwrap(bills) ?? []).flatMap((b) => (b.customers ? [b.customers.id] : [])))];
  const tiers = new Map(await Promise.all(members.map(async (id) =>
    [id, unwrap(await db.rpc("member_tier", { p_customer: id })) as unknown as { name: string; multiplier: number } | null] as const)));
  const byBill = new Map((unwrap(bills) ?? []).map((b) => [b.id, {
    presetId: b.discount_preset_id,
    member: b.customers
      ? { id: b.customers.id, name: b.customers.display_name, phone: b.customers.phone, points: b.customers.points, tier: tiers.get(b.customers.id) ?? null }
      : null,
    pointsRedeemed: b.points_redeemed,
    pointsDiscount: Number(b.points_discount),
    pointsEarned: b.points_earned,
    promotion: b.promotions
      ? { name: b.promotions.name, code: b.promotion_codes?.code ?? null, amount: Number(b.promotion_discount), referral: b.referrer_id !== null }
      : null,
  }]));
  const p = unwrap(program);
  return {
    byBill,
    shop: {
      tenantId: branch.tenant_id,
      presets: (unwrap(presets) ?? []).map((x) => ({ id: x.id, name: x.name, kind: x.kind as "percent" | "amount", value: Number(x.value) })),
      loyalty: p ? { bahtPerPoint: Number(p.baht_per_point), pointValue: Number(p.point_value), minRedeem: p.min_redeem } : null,
      paymentMethods: acceptedPaymentMethods(branch.settings),
      asksFeedback: (branch.settings as { feedback?: { enabled?: unknown } } | null)?.feedback?.enabled === true,
      referrals: Boolean(unwrap(referral)),
      memberQr: Boolean(unwrap(brand)?.line_login_channel_id),
      vatRegistered: Boolean(unwrap(brand)?.vat_registered),
      customerCode: unwrap(entered)?.code ?? null,
    },
  };
}

/*
 * Bills and payments are written only by database functions, which check
 * permissions, lock rows and recompute totals from the lines. These services
 * adapt the API shapes to those functions.
 */

export async function getCheckout(db: Db, sessionId: string): Promise<Checkout> {
  const [res, party, cash, app] = await Promise.all([
    db.rpc("session_checkout", { p_session: sessionId }),
    db.from("table_sessions").select("leftover_grams, buffet_packages(rules)").eq("id", sessionId).maybeSingle(),
    db.rpc("session_offline_cash", { p_session: sessionId }),
    db.rpc("party_delivery_app", { p_session: sessionId }),
  ]);
  type Core = Omit<Checkout, "leftover" | "receiptPrinter" | "tenantId" | "presets" | "loyalty" | "paymentMethods" | "referrals" | "memberQr" | "customerCode" | "taxInfoIncomplete" | "offlineCash" | "deliveryApp" | "asksFeedback">;
  const data = unwrap(res) as unknown as (Omit<Core, "bills"> & { bills: Array<Omit<Checkout["bills"][number], BillExtras>> }) | null;
  if (!data) throw ApiError.notFound("ไม่พบโต๊ะ");
  const [{ byBill, shop: { vatRegistered, ...shop } }, printer] = await Promise.all([
    discountsAndMembers(db, sessionId, data.session.branchId),
    db.rpc("branch_receipt_printer", { p_branch: data.session.branchId }),
  ]);
  const fee = Number((party.data?.buffet_packages?.rules as { leftover_fee_per_100g?: number } | null)?.leftover_fee_per_100g ?? 0);
  return {
    ...data,
    ...shop,
    taxInfoIncomplete: vatRegistered && !data.taxInvoices,
    bills: data.bills.map((b) => ({ ...b, ...(byBill.get(b.id) ?? NO_EXTRAS) })),
    receiptPrinter: unwrap(printer) as Checkout["receiptPrinter"],
    offlineCash: unwrap(cash) as Checkout["offlineCash"],
    deliveryApp: unwrap(app) as Checkout["deliveryApp"],
    leftover: fee > 0 ? { feePer100g: fee, grams: party.data?.leftover_grams ?? 0 } : null };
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
      p_received: body.received,
    }),
  );
  return result as unknown as PaymentResult;
}

export async function confirmPayment(db: Db, paymentId: string, accept: boolean): Promise<PaymentResult> {
  return unwrap(await db.rpc("confirm_payment", { p_payment: paymentId, p_accept: accept })) as unknown as PaymentResult;
}

/** Cancel a paid bill: refund it and give back its coupon, points and referral. */
export async function voidBill(db: Db, billId: string, body: VoidBody) {
  unwrap(await db.rpc("void_bill", {
    p_bill: billId, p_reason: body.reason, p_refund_method: body.refund === "cash" ? "cash" : undefined,
  }));
  return { id: billId };
}

export async function dayBills(db: Db, branchId: string, date?: string): Promise<DayBill[]> {
  const list = unwrap(await db.rpc("branch_day_bills", { p_branch: branchId, p_date: date })) as unknown as DayBill[];
  return list.map((b) => ({ ...b, total: Number(b.total), credited: Number(b.credited) }));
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

/** The bill's tax invoice in short and its credit notes (RLS: whoever sees the bill). */
export async function getCreditNotes(db: Db, billId: string): Promise<CreditNotes> {
  const [invoice, notes] = await Promise.all([
    db.from("tax_invoices").select("number, issued_at, buyer, total, vat, branch_id").eq("bill_id", billId).maybeSingle(),
    db.from("credit_notes").select("*").eq("bill_id", billId).order("issued_at").order("number"),
  ]);
  const inv = unwrap(invoice);
  if (!inv) throw ApiError.notFound("บิลนี้ยังไม่มีใบกำกับภาษี");
  return {
    invoice: { number: inv.number, issuedAt: inv.issued_at, buyerName: (inv.buyer as { name?: string } | null)?.name ?? "", total: Number(inv.total), vat: Number(inv.vat) },
    notes: (unwrap(notes) ?? []) as unknown as CreditNote[],
    receiptPrinter: unwrap(await db.rpc("branch_receipt_printer", { p_branch: inv.branch_id })) as Checkout["receiptPrinter"],
  };
}

/** Issue a credit note and record the refund (managers; the database checks who, how much and the day). */
export async function issueCreditNote(db: Db, billId: string, body: CreditNoteBody): Promise<CreditNote> {
  return unwrap(await db.rpc("issue_credit_note", {
    p_id: body.id, p_bill: billId, p_amount: body.amount, p_reason: body.reason, p_refund_method: body.refundMethod,
  })) as unknown as CreditNote;
}

/** A preset discount button (null takes it off). Cashiers: bill.settle. */
export async function applyPreset(db: Db, billId: string, presetId: string | null) {
  unwrap(await db.rpc("apply_discount_preset", { p_bill: billId, p_preset: presetId as string } /* null is allowed: generated types mark it required */));
  return { id: billId };
}

/** Attach a member to a bill (null detaches; any points on it come off). */
export async function setBillMember(db: Db, billId: string, customerId: string | null) {
  unwrap(await db.rpc("set_bill_member", { p_bill: billId, p_customer: customerId as string } /* null detaches */));
  return { id: billId };
}

/** Use the member's points on a bill (0 takes them off); they are taken when the bill is paid. */
export async function redeemPoints(db: Db, billId: string, points: number) {
  unwrap(await db.rpc("redeem_points", { p_bill: billId, p_points: points }));
  return { id: billId };
}

/** Apply a promotion code, coupon or referral code (replaces any promotion on the bill). */
export async function applyPromoCode(db: Db, billId: string, code: string) {
  return unwrap(await db.rpc("apply_promo_code", { p_bill: billId, p_code: code })) as unknown as { promotion: string; amount: number };
}

/** The member who showed this code goes on the bill, then their coupon if it holds one. */
export async function scanMember(db: Db, billId: string, code: string): Promise<ScanResult> {
  const r = unwrap(await db.rpc("scan_member_code", { p_bill: billId, p_code: code })) as unknown as ScanResult;
  return { ...r, amount: Number(r.amount ?? 0) };
}

/** Take the promotion off the bill. */
export async function removePromo(db: Db, billId: string) {
  unwrap(await db.rpc("remove_promo", { p_bill: billId }));
  return { id: billId };
}
