import { baht, sum, toBaht, type Satang } from './money';

export const ACCOUNTING_METHODS = ['cash', 'promptpay', 'card', 'transfer', 'other'] as const;
export type AccountingMethod = (typeof ACCOUNTING_METHODS)[number];

/** A paid bill, or a credit note (negative amounts). Baht, as the database returns them. */
export interface AccountingRow {
  kind: 'bill' | 'credit_note';
  /** Shop time: "2026-12-23", "14:05". */
  date: string;
  time: string;
  ref: string;
  /** The tax invoice's number; on a credit note, the invoice it refers to. */
  taxNumber: string | null;
  buyer: string | null;
  buyerTaxId: string | null;
  discount: number;
  service: number;
  vat: number;
  total: number;
  paid: Partial<Record<AccountingMethod, number>>;
}

export interface AccountingTotals {
  bills: number;
  creditNotes: number;
  discount: Satang;
  service: Satang;
  /** Total less VAT. */
  net: Satang;
  vat: Satang;
  total: Satang;
  paid: Record<AccountingMethod, Satang>;
}

export function accountingTotals(rows: readonly AccountingRow[]): AccountingTotals {
  const of = (pick: (r: AccountingRow) => number) => sum(rows.map((r) => baht(pick(r))));
  const vat = of((r) => r.vat);
  const total = of((r) => r.total);
  return {
    bills: rows.filter((r) => r.kind === 'bill').length,
    creditNotes: rows.filter((r) => r.kind === 'credit_note').length,
    discount: of((r) => r.discount),
    service: of((r) => r.service),
    net: total - vat,
    vat,
    total,
    paid: Object.fromEntries(ACCOUNTING_METHODS.map((m) => [m, of((r) => r.paid[m] ?? 0)])) as Record<AccountingMethod, Satang>,
  };
}

/** One entry per day that sold anything, in order. */
export function accountingDays(rows: readonly AccountingRow[]): Array<{ date: string } & AccountingTotals> {
  const days = new Map<string, AccountingRow[]>();
  for (const r of rows) days.set(r.date, [...(days.get(r.date) ?? []), r]);
  return [...days].sort(([a], [b]) => a.localeCompare(b)).map(([date, list]) => ({ date, ...accountingTotals(list) }));
}

type Cell = string | number | null;
const PAID_HEAD = ['เงินสด', 'พร้อมเพย์', 'บัตร', 'โอน', 'แอปเดลิเวอรี/อื่น ๆ'];
const paidCells = (paid: Record<AccountingMethod, Satang>) => ACCOUNTING_METHODS.map((m) => toBaht(paid[m]));

/** One line a day, the way most shops key sales into their accounting program. */
export const dailySheet = (rows: readonly AccountingRow[]): Cell[][] => [
  ['วันที่', 'จำนวนบิล', 'ใบลดหนี้', 'ส่วนลด', 'ค่าบริการ', 'มูลค่าก่อน VAT', 'VAT', 'รวมทั้งสิ้น', ...PAID_HEAD],
  ...accountingDays(rows).map((d) => [
    d.date, d.bills, d.creditNotes, toBaht(d.discount), toBaht(d.service), toBaht(d.net), toBaht(d.vat), toBaht(d.total), ...paidCells(d.paid),
  ]),
];

/** One line a document. */
export const billSheet = (rows: readonly AccountingRow[]): Cell[][] => [
  ['วันที่', 'เวลา', 'เอกสาร', 'เลขที่', 'เลขที่ใบกำกับภาษี', 'ผู้ซื้อ', 'เลขประจำตัวผู้เสียภาษี', 'ส่วนลด', 'ค่าบริการ', 'มูลค่าก่อน VAT', 'VAT', 'รวมทั้งสิ้น', ...PAID_HEAD],
  ...rows.map((r) => {
    const t = accountingTotals([r]);
    return [r.date, r.time, r.kind === 'bill' ? 'บิลขาย' : 'ใบลดหนี้', r.ref, r.taxNumber, r.buyer, r.buyerTaxId,
      toBaht(t.discount), toBaht(t.service), toBaht(t.net), toBaht(t.vat), toBaht(t.total), ...paidCells(t.paid)];
  }),
];
