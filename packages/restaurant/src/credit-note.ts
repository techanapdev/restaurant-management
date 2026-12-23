import { assertSatang, formatTHB, type Satang } from './money';
import { center, pad } from './ticket';
import { partyLines, wrapText, type TaxParty } from './tax-invoice';

/**
 * Credit notes (ใบลดหนี้) against a full tax invoice. Amounts are refunds with
 * VAT included. The database (app.credit_vat, issue_credit_note) computes the
 * same split; pgTAP 48 checks parity.
 */

/** round(a * b / c), halves up, without losing satang on large amounts. All ≥ 0, c > 0. */
const mulDiv = (a: Satang, b: Satang, c: Satang): Satang =>
  Number((BigInt(2 * a) * BigInt(b) + BigInt(c)) / BigInt(2 * c));

export interface CreditableInvoice {
  total: Satang;
  vat: Satang;
  /** Already refunded by earlier credit notes (VAT included). */
  credited: Satang;
}

/** What can still be credited on an invoice. */
export const creditRemaining = (inv: CreditableInvoice): Satang => Math.max(0, inv.total - inv.credited);

/**
 * Split a refund into value and VAT. Computed on running totals, so notes that
 * add up to the whole invoice also add up to exactly its VAT.
 */
export function creditSplit(inv: CreditableInvoice, amount: Satang): { value: Satang; vat: Satang } {
  assertSatang(amount);
  if (amount <= 0 || amount > creditRemaining(inv)) throw new Error('credit must be between 0 and what is left on the invoice');
  const vat = mulDiv(inv.vat, inv.credited + amount, inv.total) - mulDiv(inv.vat, inv.credited, inv.total);
  return { value: amount - vat, vat };
}

export interface CreditNoteDoc {
  number: string;
  issuedAt: Date;
  seller: TaxParty;
  buyer: TaxParty;
  invoiceNumber: string;
  invoiceDate: Date;
  /** Values before VAT. */
  originalValue: Satang;
  creditedBefore: Satang;
  correctValue: Satang;
  difference: Satang;
  vat: Satang;
  total: Satang;
  /** e.g. 0.07 */
  vatRate: number;
  reason: string;
  refundMethod: string;
}

const money = (s: Satang) => formatTHB(s).replace('฿', '');
const day = (d: Date) => d.toLocaleDateString('th-TH', { dateStyle: 'medium', timeZone: 'Asia/Bangkok' });

/** Plain-text credit note for the receipt printer. */
export function formatCreditNote(doc: CreditNoteDoc, width = 48): string {
  const rule = '-'.repeat(width);
  const out = [
    center('ใบลดหนี้', width),
    rule,
    ...partyLines('ผู้ขาย', doc.seller, width),
    rule,
    `เลขที่ ${doc.number}`,
    pad('วันที่', day(doc.issuedAt), width),
    'อ้างอิงใบกำกับภาษี',
    `เลขที่ ${doc.invoiceNumber}`,
    pad('วันที่', day(doc.invoiceDate), width),
    rule,
    ...partyLines('ผู้ซื้อ', doc.buyer, width),
    rule,
    ...wrapText(`เหตุผล: ${doc.reason}`, width),
    rule,
    pad('มูลค่าตามใบกำกับเดิม', money(doc.originalValue), width),
  ];
  if (doc.creditedBefore > 0) out.push(pad('ลดหนี้ไปแล้วก่อนหน้า', `-${money(doc.creditedBefore)}`, width));
  out.push(
    pad('มูลค่าที่ถูกต้อง', money(doc.correctValue), width),
    pad('ผลต่าง', money(doc.difference), width),
    pad(`ภาษีมูลค่าเพิ่ม ${Math.round(doc.vatRate * 1000) / 10}%`, money(doc.vat), width),
    pad('รวมลดหนี้', money(doc.total), width),
    pad('คืนเงินโดย', doc.refundMethod, width),
    rule,
  );
  return out.join('\n');
}
