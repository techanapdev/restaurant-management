import { formatTHB, type Satang } from './money';
import { center, displayWidth, pad } from './ticket';

/** Change to hand back for cash tendered against what is due (never negative). */
export const changeDue = (tendered: Satang, due: Satang): Satang => Math.max(0, tendered - due);

const NOTES: Satang[] = [2000, 5000, 10000, 50000, 100000];

/**
 * Likely cash amounts a customer hands over for `due`: the exact amount, then
 * the next round amounts made from Thai notes (20, 50, 100, 500, 1000).
 */
export function cashSuggestions(due: Satang, max = 4): Satang[] {
  if (due <= 0) return [];
  const out = new Set<Satang>([due]);
  for (const note of NOTES) {
    const rounded = Math.ceil(due / note) * note;
    if (rounded > due) out.add(rounded);
  }
  return [...out].sort((a, b) => a - b).slice(0, max);
}

export interface ReceiptLine {
  description: string;
  qty: number;
  amount: Satang;
}

export interface Receipt {
  shopName: string;
  branchName: string;
  where: string;
  billRef: string;
  at: Date;
  lines: ReceiptLine[];
  subtotal: Satang;
  discount: Satang;
  serviceCharge: Satang;
  vat: Satang;
  vatMode: 'none' | 'inclusive' | 'exclusive';
  total: Satang;
  payments: Array<{ method: string; amount: Satang }>;
  change?: Satang;
}

const qtyText = (q: number) => (Number.isInteger(q) ? String(q) : q.toFixed(3).replace(/0+$/, ''));
const money = (s: Satang) => formatTHB(s).replace('฿', '');

/** Plain-text receipt (abbreviated, not a full tax invoice) for a thermal printer. */
export function formatReceipt(r: Receipt, width = 32): string {
  const rule = '-'.repeat(width);
  const time = r.at.toLocaleString('th-TH', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Bangkok' });
  const out = [center(r.shopName, width), center(r.branchName, width), rule, pad(r.where, `#${r.billRef}`, width), pad('', time, width), rule];
  for (const l of r.lines) {
    const amount = money(l.amount);
    const label = `${qtyText(l.qty)} ${l.description}`;
    if (displayWidth(label) + 1 + amount.length <= width) out.push(pad(label, amount, width));
    else out.push(label, pad('', amount, width));
  }
  out.push(rule, pad('รวม', money(r.subtotal), width));
  if (r.discount > 0) out.push(pad('ส่วนลด', `-${money(r.discount)}`, width));
  if (r.serviceCharge > 0) out.push(pad('ค่าบริการ', money(r.serviceCharge), width));
  if (r.vatMode === 'exclusive') out.push(pad('VAT', money(r.vat), width));
  out.push(pad('ยอดสุทธิ', money(r.total), width));
  if (r.vatMode === 'inclusive' && r.vat > 0) out.push(pad('(รวม VAT แล้ว', `${money(r.vat)})`, width));
  out.push(rule);
  for (const p of r.payments) out.push(pad(p.method, money(p.amount), width));
  if (r.change && r.change > 0) out.push(pad('เงินทอน', money(r.change), width));
  out.push(rule, center('ขอบคุณที่ใช้บริการ', width));
  return out.join('\n');
}
