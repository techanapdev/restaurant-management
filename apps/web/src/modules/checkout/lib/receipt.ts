import { baht, formatCreditNote, formatReceipt, formatTaxInvoice, orderRef, paperColumns } from "@rm/restaurant";
import { printText } from "@/lib/print";
import { qrImage } from "@/lib/qr-image";
import { feedbackLink } from "@/modules/feedback/api-client";
import { feedbackUrl } from "@/modules/feedback/constants";
import { printDocument } from "@/modules/printing/api-client";
import type { Bill, Checkout, CreditNote, TaxInvoice } from "../schema";
import { PAYMENT_LABELS } from "../payment-methods";

/** "โต๊ะ T1" for a table party, the counter label (e.g. "กลับบ้าน #1A2B") otherwise. */
export const placeLabel = (s: Checkout["session"]) => (s.atTable ? `โต๊ะ ${s.label}` : s.label);

type Where = Checkout["receiptPrinter"];

/**
 * Print on the branch's receipt printer through its bridge when it has one,
 * otherwise on this device through the browser. Resolves when the job is
 * queued (bridge) or the dialog closes (browser).
 */
async function output(where: Where, billId: string, layout: (columns: number) => string, devicePaperMm: 58 | 80, rateable = false) {
  if (where) {
    await printDocument(billId, layout(paperColumns(where.width)), rateable);
    return "bridge" as const;
  }
  // The receipt matters more than the code: print without it when it can't be had.
  const token = rateable ? await feedbackLink(billId).then((r) => r.token, () => null) : null;
  await printText(layout(paperColumns(devicePaperMm)), devicePaperMm,
    token ? { caption: "ให้คะแนนมื้อนี้", imageSrc: await qrImage(feedbackUrl(window.location.origin, token)) } : undefined);
  return "device" as const;
}

/** A bill's receipt (cash change is only known on this device, so it is formatted here). */
export function printReceipt(checkout: Checkout, bill: Bill, change?: number) {
  return output(checkout.receiptPrinter, bill.id, (width) => formatReceipt({
    shopName: checkout.shopName,
    branchName: checkout.branch.name,
    where: placeLabel(checkout.session),
    billRef: orderRef(bill.id),
    at: new Date(bill.closedAt ?? Date.now()),
    lines: bill.lines.map((l) => ({ description: l.description, qty: Number(l.qty), amount: baht(l.amount) })),
    subtotal: baht(bill.subtotal),
    discount: baht(bill.discount),
    serviceCharge: baht(bill.serviceCharge),
    vat: baht(bill.vat),
    vatMode: checkout.branch.billing.vatMode ?? "inclusive",
    total: baht(bill.total),
    payments: bill.payments
      .filter((p) => p.status === "confirmed")
      .map((p) => ({ method: PAYMENT_LABELS[p.method], amount: baht(p.amount) })),
    change: change === undefined ? undefined : baht(change),
  }, width), 58, checkout.asksFeedback && bill.status === "paid");
}

/** A full tax invoice from what the server issued (80 mm on the device). */
export function printTaxInvoice(checkout: Checkout, invoice: TaxInvoice, bill: Bill) {
  return output(checkout.receiptPrinter, bill.id, (width) => formatTaxInvoice({
    number: invoice.number,
    issuedAt: new Date(invoice.issued_at),
    seller: invoice.seller,
    buyer: invoice.buyer,
    lines: bill.lines.map((l) => ({ description: l.description, qty: Number(l.qty), amount: baht(l.amount) })),
    subtotal: baht(invoice.subtotal),
    discount: baht(invoice.discount),
    serviceCharge: baht(invoice.service_charge),
    vat: baht(invoice.vat),
    total: baht(invoice.total),
    vatMode: invoice.vat_mode,
    vatRate: invoice.vat_rate ?? checkout.branch.billing.vatRate ?? 0.07,
  }, width), 80);
}

/** A credit note from what the server issued, on the same printer as the invoice. */
export function printCreditNote(where: Where, billId: string, n: CreditNote) {
  return output(where, billId, (width) => formatCreditNote({
    number: n.number,
    issuedAt: new Date(n.issued_at),
    seller: n.seller,
    buyer: n.buyer,
    invoiceNumber: n.invoice_number,
    invoiceDate: new Date(n.invoice_date),
    originalValue: baht(n.original_value),
    creditedBefore: baht(n.credited_before),
    correctValue: baht(n.correct_value),
    difference: baht(n.difference),
    vat: baht(n.vat),
    total: baht(n.total),
    vatRate: n.vat_rate,
    reason: n.reason,
    refundMethod: PAYMENT_LABELS[n.refund_method],
  }, width), 80);
}
