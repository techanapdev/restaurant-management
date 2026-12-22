import { baht, formatReceipt, orderRef } from "@rm/restaurant";
import { printText } from "@/lib/print";
import { PAYMENT_LABELS, type Bill, type Checkout } from "../schema";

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
