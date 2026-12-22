import { baht, formatReceipt, formatTaxInvoice, orderRef } from "@rm/restaurant";
import { printText } from "@/lib/print";
import { PAYMENT_LABELS, type Bill, type Checkout, type TaxInvoice } from "../schema";

/** "โต๊ะ T1" for a table party, the counter label (e.g. "กลับบ้าน #1A2B") otherwise. */
export const placeLabel = (s: Checkout["session"]) => (s.atTable ? `โต๊ะ ${s.label}` : s.label);

/** Print a bill's receipt on the device printer (cash change is only known on this device). */
export function printReceipt(checkout: Checkout, bill: Bill, change?: number) {
  const text = formatReceipt({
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
  });
  return printText(text);
}

/** Print a full tax invoice (80 mm paper) from what the server issued. */
export function printTaxInvoice(invoice: TaxInvoice, bill: Bill, vatRate: number) {
  const text = formatTaxInvoice({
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
    vatRate,
  }, 48);
  return printText(text, 80);
}
