import { formatTHB, type Satang } from './money';
import { center, displayWidth, pad } from './ticket';

/** Thai 13-digit tax / national id with its check digit (same rule as the database). */
export function isValidThaiTaxId(id: string): boolean {
  if (!/^\d{13}$/.test(id)) return false;
  const sum = [...id.slice(0, 12)].reduce((acc, d, i) => acc + Number(d) * (13 - i), 0);
  return (11 - (sum % 11)) % 10 === Number(id[12]);
}

/** "สำนักงานใหญ่" for 00000, otherwise "สาขาที่ 00001". */
export const branchText = (code: string) => (code === '00000' ? 'สำนักงานใหญ่' : `สาขาที่ ${code}`);

export interface TaxParty {
  name: string;
  taxId: string;
  branchCode: string;
  address: string;
}

export interface TaxInvoiceDoc {
  number: string;
  issuedAt: Date;
  seller: TaxParty;
  buyer: TaxParty;
  lines: Array<{ description: string; qty: number; amount: Satang }>;
  subtotal: Satang;
  discount: Satang;
  serviceCharge: Satang;
  vat: Satang;
  total: Satang;
  vatMode: 'inclusive' | 'exclusive';
  /** e.g. 0.07 */
  vatRate: number;
}

const money = (s: Satang) => formatTHB(s).replace('฿', '');

/** Wrap text to `width` display columns (Thai marks take no column). */
export function wrapText(text: string, width: number): string[] {
  const out: string[] = [];
  let line = '';
  for (const word of text.split(/\s+/)) {
    const next = line ? `${line} ${word}` : word;
    if (displayWidth(next) <= width || !line) line = next;
    else {
      out.push(line);
      line = word;
    }
  }
  if (line) out.push(line);
  return out;
}

/** A seller or buyer as printed on a tax document. */
export const partyLines = (title: string, p: TaxParty, width: number): string[] => [
  title,
  ...wrapText(p.name, width),
  `เลขประจำตัวผู้เสียภาษี ${p.taxId}`,
  branchText(p.branchCode),
  ...wrapText(p.address, width),
];

/**
 * Plain-text full tax invoice (ใบกำกับภาษีเต็มรูป) for an 80 mm printer:
 * seller and buyer names, tax ids, branches and addresses, number, date,
 * items, and the VAT shown separately.
 */
export function formatTaxInvoice(doc: TaxInvoiceDoc, width = 48): string {
  const rule = '-'.repeat(width);
  const date = doc.issuedAt.toLocaleDateString('th-TH', { dateStyle: 'medium', timeZone: 'Asia/Bangkok' });
  // Same for inclusive and exclusive VAT: the total always contains the VAT.
  const beforeVat = doc.total - doc.vat;
  const out = [
    center('ใบกำกับภาษี / ใบเสร็จรับเงิน', width),
    rule,
    ...partyLines('ผู้ขาย', doc.seller, width),
    rule,
    pad(`เลขที่ ${doc.number}`, date, width),
    rule,
    ...partyLines('ผู้ซื้อ', doc.buyer, width),
    rule,
  ];
  for (const l of doc.lines) {
    const label = `${Number.isInteger(l.qty) ? l.qty : l.qty.toFixed(3).replace(/0+$/, '')} ${l.description}`;
    const amount = money(l.amount);
    if (displayWidth(label) + 1 + amount.length <= width) out.push(pad(label, amount, width));
    else out.push(label, pad('', amount, width));
  }
  out.push(rule, pad('รวม', money(doc.subtotal), width));
  if (doc.discount > 0) out.push(pad('ส่วนลด', `-${money(doc.discount)}`, width));
  if (doc.serviceCharge > 0) out.push(pad('ค่าบริการ', money(doc.serviceCharge), width));
  out.push(pad('มูลค่าสินค้า/บริการ (ก่อน VAT)', money(beforeVat), width));
  out.push(pad(`ภาษีมูลค่าเพิ่ม ${Math.round(doc.vatRate * 1000) / 10}%`, money(doc.vat), width));
  out.push(pad('รวมทั้งสิ้น', money(doc.total), width), rule);
  return out.join('\n');
}
