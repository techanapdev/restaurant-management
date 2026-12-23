import { type Satang, formatTHB, roundSatang } from './money';
import { center, pad } from './ticket';

/**
 * Daily close and cash drawer. The database (app.drawer_cash) computes the
 * same expected cash when it closes a drawer; pgTAP 27 checks parity.
 */

export interface DrawerCash {
  openingFloat: Satang;
  /** Confirmed cash payments while the drawer was open. */
  cashSales: Satang;
  /** Cash handed back to customers (none recorded yet). */
  cashRefunds?: Satang;
  payIns: Satang;
  payOuts: Satang;
}

/** Cash that should be in the drawer: float + cash sales − refunds + pay-ins − pay-outs. */
export function expectedCash(d: DrawerCash): Satang {
  return roundSatang(d.openingFloat + d.cashSales - (d.cashRefunds ?? 0) + d.payIns - d.payOuts);
}

/** Counted minus expected, to the satang: negative = short, positive = over. */
export const cashDifference = (counted: Satang, expected: Satang): Satang => roundSatang(counted) - roundSatang(expected);

export type CashStatus = 'exact' | 'short' | 'over';
export const cashStatus = (difference: Satang): CashStatus => (difference === 0 ? 'exact' : difference < 0 ? 'short' : 'over');

/** Thai banknotes, largest first (baht). */
export const BANKNOTES = [1000, 500, 100, 50, 20] as const;
export type Banknote = (typeof BANKNOTES)[number];

/** A count by note, plus loose coins as one amount. */
export interface CashCount {
  notes: Partial<Record<Banknote, number>>;
  coins: Satang;
}

/** Total of a count. Negative or fractional note counts are treated as 0 / whole. */
export function countTotal(c: CashCount): Satang {
  let total = Math.max(0, roundSatang(c.coins));
  for (const n of BANKNOTES) total += Math.max(0, Math.floor(c.notes[n] ?? 0)) * n * 100;
  return total;
}

/** What the database stores for a count: {"1000": 2, ..., "coins": 35.5} (baht). */
export function countToJson(c: CashCount): Record<string, number> {
  const out: Record<string, number> = {};
  for (const n of BANKNOTES) {
    const q = Math.max(0, Math.floor(c.notes[n] ?? 0));
    if (q > 0) out[String(n)] = q;
  }
  if (c.coins > 0) out.coins = roundSatang(c.coins) / 100;
  return out;
}

export interface ZReport {
  shopName: string;
  branchName: string;
  businessDate: string; // YYYY-MM-DD
  closedAt: Date;
  closedBy: string;
  byMethod: Array<{ label: string; amount: Satang }>;
  paymentsTotal: Satang;
  billsCount: number;
  discountsTotal: Satang;
  voidsCount: number;
  voidsTotal: Satang;
  /** Refunds by credit note, already taken off the amounts above. */
  creditNotes?: { count: number; total: Satang };
  cash: { expected: Satang; counted: Satang; difference: Satang } | null;
  note?: string | null;
}

const money = (s: Satang) => formatTHB(s).replace('฿', '');
const signed = (s: Satang) => (s > 0 ? `+${money(s)}` : money(s));

/** Plain-text Z-report (end-of-day summary) for a thermal printer. */
export function formatZReport(z: ZReport, width = 32): string {
  const rule = '-'.repeat(width);
  const [y, m, d] = z.businessDate.split('-').map(Number) as [number, number, number];
  const date = new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('th-TH', { dateStyle: 'medium', timeZone: 'UTC' });
  const at = z.closedAt.toLocaleString('th-TH', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Bangkok' });
  const out = [
    center(z.shopName, width), center(z.branchName, width), center('สรุปปิดรอบ (Z)', width), rule,
    pad('วันที่', date, width), pad('ปิดเมื่อ', at, width), pad('โดย', z.closedBy || '-', width), rule,
  ];
  for (const p of z.byMethod) out.push(pad(p.label, money(p.amount), width));
  out.push(rule, pad('รวมรับเงิน', money(z.paymentsTotal), width), pad('จำนวนบิล', String(z.billsCount), width));
  out.push(pad('ส่วนลด', money(z.discountsTotal), width), pad(`ยกเลิก ${z.voidsCount} รายการ`, money(z.voidsTotal), width));
  if (z.creditNotes && z.creditNotes.count > 0) {
    out.push(pad(`ใบลดหนี้ ${z.creditNotes.count} ใบ (หักแล้ว)`, `-${money(z.creditNotes.total)}`, width));
  }
  if (z.cash) {
    out.push(rule, pad('เงินสดที่ควรมี', money(z.cash.expected), width), pad('นับได้', money(z.cash.counted), width));
    out.push(pad(z.cash.difference < 0 ? 'ขาด' : z.cash.difference > 0 ? 'เกิน' : 'ตรง', signed(z.cash.difference), width));
  }
  if (z.note) out.push(rule, z.note);
  out.push(rule, '', 'ลงชื่อ ' + '.'.repeat(Math.max(4, width - 7)));
  return out.join('\n');
}
