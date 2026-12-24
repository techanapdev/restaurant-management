/**
 * What delivery apps say they paid, against the orders staff keyed in.
 * The apps do not publish their report layouts, so columns are guessed from the headings and a person confirms them.
 */
import { DELIVERY_APPS, deliveryAppName, type DeliveryApp, type DeliveryRates } from './delivery-apps';
import { baht, sum, toBaht, type Satang } from './money';

// Reading a report ---------------------------------------------------------------------------------------------------

export const PAYOUT_FIELDS = [
  { key: 'ref', name: 'เลขออร์เดอร์', required: true },
  { key: 'date', name: 'วันที่', required: true },
  { key: 'gross', name: 'ยอดขายก่อนหัก', required: true },
  { key: 'fee', name: 'ค่า GP', required: false },
  { key: 'feeVat', name: 'VAT ของค่า GP', required: false },
  { key: 'net', name: 'ยอดที่ร้านได้รับ', required: false },
  { key: 'status', name: 'สถานะ', required: false },
  { key: 'type', name: 'ประเภทรายการ', required: false },
  { key: 'store', name: 'ร้านหรือสาขา', required: false },
] as const;
export type PayoutField = (typeof PAYOUT_FIELDS)[number]['key'];
/** Which column (0 is the first) holds each field. */
export type PayoutColumns = Partial<Record<PayoutField, number>>;

export type PayoutLineKind = 'order' | 'cancelled' | 'other';
export interface PayoutLine {
  kind: PayoutLineKind;
  ref: string | null;
  /** YYYY-MM-DD at the shop. */
  date: string;
  gross: Satang;
  /** Commission with its VAT, as a positive amount. */
  fee: Satang;
  net: Satang;
  /** What the app calls a line that is not an order: an ad, a correction. */
  label: string | null;
}

const FEE = /commission|คอมมิช|\bgp\b|ค่าธรรมเนียม|service fee|platform fee/;
const TAX = /vat|tax|ภาษี/;
/** Best heading first. A heading serves one field. */
const HEADINGS: Record<PayoutField, { like: RegExp[]; not?: RegExp }> = {
  ref: { like: [/short order/, /^order (id|no|number|code)/, /(เลข|รหัส).*(ออ[รเ]|คำสั่ง)/, /order (id|no|number|code)|booking (id|code)/, /^(order|ออ[รเ]\S*|คำสั่งซื้อ)$/] },
  date: { like: [/(order|created|transaction).*(date|time|on)$/, /วันที่.*(สั่ง|ออ[รเ]|ทำรายการ)/, /^(date|วันที่)/, /วันที่|date|time/], not: /โอน|transfer|payout|settle|update/ },
  feeVat: { like: [/./], not: /รวม|incl/ },
  fee: { like: [FEE], not: /rate|%|อัตรา/ },
  net: { like: [/สุทธิ|ร้านได้รับ|ยอดโอน|เงินโอน|รับจริง/, /net (total|amount|payout|income|earning|settlement)/, /payout|settlement amount|earnings?|^total$/], not: /ขาย|sales|date|id|วันที่/ },
  gross: { like: [/^net sales/, /gross/, /(ยอด|ราคา|มูลค่า|ค่า).*(ขาย|อาหาร|สินค้า|ออ[รเ]|คำสั่ง)/, /(food|item|order|sales?).*(amount|total|price|value)/, /^(amount|subtotal|sales|ยอดเงิน|จำนวนเงิน|ราคา)/], not: /id|ส่วนลด|discount/ },
  status: { like: [/status|สถานะ/] },
  type: { like: [/^(transaction )?type$/, /ประเภท/, /category|type/] },
  store: { like: [/^(store|outlet|branch|merchant|restaurant)( name)?$/, /^(ชื่อ)?(ร้าน|สาขา)/], not: /ได้รับ/ },
};
const heading = (s: string) => s.toLowerCase().replace(/[_\-./()[\]:*฿]+/g, ' ').replace(/\s+/g, ' ').trim();

export function guessColumns(headings: readonly string[]): PayoutColumns {
  const names = headings.map(heading);
  const taken = new Set<number>();
  const found: PayoutColumns = {};
  for (const field of ['ref', 'date', 'feeVat', 'fee', 'net', 'gross', 'status', 'type', 'store'] as const) {
    const { like, not } = HEADINGS[field];
    const fits = (n: string) => n !== '' && !not?.test(n)
      && (field === 'feeVat' ? FEE.test(n) && TAX.test(n) : field === 'fee' ? !TAX.test(n) || /รวม|incl/.test(n) : true);
    for (const re of like) {
      const at = names.findIndex((n, i) => !taken.has(i) && fits(n) && re.test(n));
      if (at < 0) continue;
      found[field] = at;
      taken.add(at);
      break;
    }
  }
  return found;
}

const score = (c: PayoutColumns) => Object.keys(c).length + (['ref', 'date', 'gross'] as const).filter((f) => c[f] !== undefined).length * 2;

/** The sheet and the row of headings that look most like a list of orders: reports start with a title or a summary. */
export function findTable(sheets: ReadonlyArray<{ rows: ReadonlyArray<readonly string[]> }>): { sheet: number; row: number; columns: PayoutColumns } {
  let best = { sheet: 0, row: 0, columns: {} as PayoutColumns };
  sheets.forEach(({ rows }, sheet) => rows.slice(0, 40).forEach((cells, row) => {
    const columns = guessColumns(cells);
    if (score(columns) > score(best.columns)) best = { sheet, row, columns };
  }));
  return best;
}

/** The last choice for this app, if the new file has the same headings. */
export function rememberedColumns(headings: readonly string[], saved: Partial<Record<PayoutField, string>>): PayoutColumns | null {
  const entries = Object.entries(saved).map(([f, name]) => [f, headings.indexOf(name)] as const);
  return entries.length > 0 && entries.every(([, at]) => at >= 0) ? Object.fromEntries(entries) : null;
}

/** What is still missing before the file can be read, for the person choosing columns. */
export function columnsProblem(c: PayoutColumns): string | null {
  const missing = PAYOUT_FIELDS.filter((f) => f.required && c[f.key] === undefined).map((f) => f.name);
  if (missing.length > 0) return `เลือกคอลัมน์ ${missing.join(', ')}`;
  if (c.fee === undefined && c.net === undefined) return 'เลือกคอลัมน์ค่า GP หรือยอดที่ร้านได้รับ อย่างน้อยหนึ่งอย่าง';
  const used = Object.values(c);
  return new Set(used).size < used.length ? 'มีคอลัมน์ที่เลือกซ้ำกัน' : null;
}

/** "฿1,234.50", "(12.00)", "-12" → satang; null when it is not an amount. */
export function parseAmount(text: string): Satang | null {
  const s = text.replace(/[฿,\s]|thb|บาท/gi, '').replace(/[−–]/g, '-');
  if (s === '' || s === '-') return 0;
  const m = /^(\()?([+-]?)(\d*\.?\d+|\d+\.)(e[+-]?\d{1,2})?(\))?$/i.exec(s);
  if (!m || Boolean(m[1]) !== Boolean(m[5])) return null;
  const value = baht(Number(m[3] + (m[4] ?? '')));
  if (Math.abs(value) > 1_000_000_000) return null;
  return value === 0 ? 0 : m[1] || m[2] === '-' ? -value : value;
}

const MONTHS = [['jan', 'ม.ค', 'มกรา'], ['feb', 'ก.พ', 'กุมภา'], ['mar', 'มี.ค', 'มีนา'], ['apr', 'เม.ย', 'เมษา'], ['may', 'พ.ค', 'พฤษภา'], ['jun', 'มิ.ย', 'มิถุนา'],
  ['jul', 'ก.ค', 'กรกฎา'], ['aug', 'ส.ค', 'สิงหา'], ['sep', 'ก.ย', 'กันยา'], ['oct', 'ต.ค', 'ตุลา'], ['nov', 'พ.ย', 'พฤศจิกา'], ['dec', 'ธ.ค', 'ธันวา']];
const SHOP_OFFSET = 7 * 3_600_000;

function day(y: number, m: number, d: number): string | null {
  // 2569 and 69 are Buddhist years.
  const year = y >= 2400 ? y - 543 : y >= 100 ? y : y >= 60 ? y + 1957 : y + 2000;
  const at = new Date(Date.UTC(year, m - 1, d));
  return year >= 2015 && year <= 2100 && at.getUTCMonth() === m - 1 && at.getUTCDate() === d ? at.toISOString().slice(0, 10) : null;
}

/** The day in a cell, however the app or Excel wrote it. `monthFirst` is for 12/31/2026. */
export function parseDay(text: string, monthFirst = false): string | null {
  const s = text.trim().toLowerCase();
  if (/^\d{5}(\.\d+)?$/.test(s)) return new Date(Date.UTC(1899, 11, 30) + Math.floor(Number(s)) * 86_400_000).toISOString().slice(0, 10);
  if (/^\d{4}-\d\d-\d\dt.*(z|[+-]\d\d:?\d\d)$/.test(s)) {
    const at = Date.parse(s.toUpperCase());
    return Number.isNaN(at) ? null : new Date(at + SHOP_OFFSET).toISOString().slice(0, 10);
  }
  let m = /^(\d{4})[-/.]?(\d\d?)[-/.]?(\d\d?)(?!\d)/.exec(s);
  if (m) return day(+m[1]!, +m[2]!, +m[3]!);
  m = /^(\d\d?)[-/.](\d\d?)[-/.](\d{4}|\d\d)(?!\d)/.exec(s);
  if (m) return monthFirst ? day(+m[3]!, +m[1]!, +m[2]!) : day(+m[3]!, +m[2]!, +m[1]!);
  const month = MONTHS.findIndex((names) => names.some((n) => s.includes(n))) + 1;
  if (month === 0) return null;
  m = /(?:^|\D)(\d\d?)\D+(\d{4}|\d\d)(?!\d)/.exec(s);
  return m ? day(+m[2]!, month, +m[1]!) : null;
}

/** Whether a column of dates writes the month first: some second number is above 12 and no first one is. */
const isMonthFirst = (cells: readonly string[]) => {
  const parts = cells.flatMap((c) => { const m = /^\s*(\d\d?)[-/.](\d\d?)[-/.]\d/.exec(c); return m ? [[+m[1]!, +m[2]!] as const] : []; });
  return parts.some(([, b]) => b > 12) && parts.every(([a]) => a <= 12);
};

const CANCELLED = /cancel|ยกเลิก|fail|reject|ปฏิเสธ|ไม่สำเร็จ/i;
const NOT_ORDER = /adjust|\bads?\b|advert|deduct|penalt|refund|ปรับ|โฆษณา|หัก|คืนเงิน/i;
export const PAYOUT_MAX_LINES = 5000;

export interface PayoutReading { lines: PayoutLine[]; from: string; to: string; skipped: Array<{ row: number; reason: string }> }

const cellOf = (columns: PayoutColumns) => (r: readonly string[], f: PayoutField) => (columns[f] === undefined ? '' : (r[columns[f]] ?? '').trim());

/** The shops in a report of several branches. */
export const payoutStores = (rows: ReadonlyArray<readonly string[]>, headingRow: number, columns: PayoutColumns): string[] =>
  [...new Set(rows.slice(headingRow + 1).map((r) => cellOf(columns)(r, 'store')).filter((s) => s !== ''))];

/** The lines under a row of headings, of one `store` if given. Rows that cannot be read are listed, never guessed. */
export function readPayoutLines(rows: ReadonlyArray<readonly string[]>, headingRow: number, columns: PayoutColumns, store?: string): PayoutReading {
  const cell = cellOf(columns);
  const body = rows.slice(headingRow + 1);
  const monthFirst = isMonthFirst(body.map((r) => cell(r, 'date')));
  // Some reports show commission as a negative number.
  const sign = (f: 'fee' | 'feeVat') => (sum(body.map((r) => parseAmount(cell(r, f)) ?? 0)) < 0 ? -1 : 1);
  const feeSign = sign('fee');
  const vatSign = sign('feeVat');

  const lines = new Map<string, PayoutLine>();
  const skipped: PayoutReading['skipped'] = [];
  body.forEach((r, i) => {
    if (r.every((c) => c.trim() === '') || (store && cell(r, 'store') !== store)) return;
    const row = headingRow + i + 2;
    const date = parseDay(cell(r, 'date'), monthFirst);
    if (!date) {
      const total = /^(grand )?total|^รวม|^ยอดรวม/i.test(r.find((c) => c.trim() !== '')!.trim());
      if (!total) skipped.push({ row, reason: cell(r, 'date') === '' ? 'ไม่มีวันที่' : 'อ่านวันที่ไม่ได้' });
      return;
    }
    const amounts = (['gross', 'fee', 'feeVat', 'net'] as const).map((f) => parseAmount(cell(r, f)));
    if (amounts.some((a) => a === null)) {
      skipped.push({ row, reason: 'อ่านจำนวนเงินไม่ได้' });
      return;
    }
    const [gross, feeOnly, feeVat, netCell] = amounts as [Satang, Satang, Satang, Satang];
    const type = cell(r, 'type');
    const ref = cell(r, 'ref').replace(/^#/, '').slice(0, 40) || null;
    const kind: PayoutLineKind = !ref || NOT_ORDER.test(type) || NOT_ORDER.test(cell(r, 'status')) ? 'other'
      : CANCELLED.test(cell(r, 'status')) || CANCELLED.test(type) ? 'cancelled' : 'order';
    const fee = columns.fee === undefined ? gross - netCell : feeOnly * feeSign + feeVat * vatSign;
    const net = columns.net === undefined ? gross - fee : netCell;
    const line: PayoutLine = kind === 'other' ? { kind, ref, date, gross: 0, fee: 0, net, label: type.slice(0, 60) || null } : { kind, ref, date, gross, fee, net, label: null };
    // An order spread over several rows is one order; two equal ads are two.
    const key = kind === 'other' ? `${i}` : `${kind}|${ref}|${date}`;
    const same = lines.get(key);
    lines.set(key, same ? { ...same, gross: same.gross + line.gross, fee: same.fee + line.fee, net: same.net + line.net } : line);
  });
  const list = [...lines.values()];
  const days = list.map((l) => l.date).sort();
  return { lines: list, from: days[0] ?? '', to: days.at(-1) ?? '', skipped };
}

function groupBy<T, K>(items: readonly T[], key: (item: T) => K): Map<K, T[]> {
  const groups = new Map<K, T[]>();
  for (const item of items) {
    const k = key(item);
    const group = groups.get(k);
    if (group) group.push(item);
    else groups.set(k, [item]);
  }
  return groups;
}

// Checking it against the till ------------------------------------------------------------------------------------------

export interface KeyedOrder { id: string; app: DeliveryApp; ref: string | null; date: string; total: Satang }
export type AppLine = PayoutLine & { app: DeliveryApp };
export interface Coverage { app: DeliveryApp; from: string; to: string }

/**
 * ok: both agree. amount: found, but the app sold it for another amount. cancelled: the app cancelled it, the till took the money.
 * no_bill: the app has it, the till has no paid bill. not_paid: the till has it, the app's reports for that day do not.
 */
export type CheckStatus = 'ok' | 'amount' | 'cancelled' | 'no_bill' | 'not_paid';
export interface CheckRow {
  status: CheckStatus;
  app: DeliveryApp;
  date: string;
  line: AppLine | null;
  bill: KeyedOrder | null;
  /** Found by day and amount alone: the number was not keyed, or not the same. */
  guessed: boolean;
}

/** Apps round, and so do people. */
const CLOSE: Satang = 100;
const close = (a: Satang, b: Satang) => Math.abs(a - b) <= CLOSE;
const plainRef = (ref: string | null) => (ref ?? '').toUpperCase().replace(/[^\p{L}\p{N}]/gu, '');
const dayNumber = (d: string) => Date.parse(`${d}T00:00:00Z`) / 86_400_000;
/** Staff often key only the last digits. */
const endsAlike = (a: string, b: string) => Math.min(a.length, b.length) >= 3 && (a.endsWith(b) || b.endsWith(a));

function pairUp(lines: readonly AppLine[], bills: readonly KeyedOrder[]) {
  const pairs = new Map<AppLine, { bill: KeyedOrder; guessed: boolean }>();
  const used = new Set<KeyedOrder>();
  // Worked out once: every line is held against every order of three days.
  const plains = new Map<AppLine | KeyedOrder, string>([...lines, ...bills].map((x) => [x, plainRef(x.ref)]));
  const plain = (x: AppLine | KeyedOrder) => plains.get(x)!;
  const byDay = groupBy(bills, (b) => dayNumber(b.date));
  /** Orders near midnight may fall on the next day at the till. */
  const near = (l: AppLine, days: number) => {
    const d = dayNumber(l.date);
    return Array.from({ length: 2 * days + 1 }, (_, i) => byDay.get(d - days + i) ?? []).flat().filter((b) => !used.has(b));
  };
  const take = (l: AppLine, bill: KeyedOrder, guessed: boolean) => { pairs.set(l, { bill, guessed }); used.add(bill); };
  const open = () => lines.filter((l) => !pairs.has(l));

  // The same number: the same day first, then the closest amount.
  for (const days of [0, 1]) {
    for (const l of open()) {
      const bill = near(l, days).filter((b) => plain(b) !== '' && plain(b) === plain(l))
        .sort((a, b) => Math.abs(a.total - l.gross) - Math.abs(b.total - l.gross))[0];
      if (bill) take(l, bill, false);
    }
  }
  // Looser matches count only when there is one candidate on both sides.
  const only = (days: number, test: (l: AppLine, b: KeyedOrder) => boolean, guessed: boolean) => {
    const claims = open().map((l) => [l, near(l, days).filter((b) => test(l, b))] as const);
    const wanted = new Map<KeyedOrder, number>();
    for (const [, found] of claims) for (const b of found) wanted.set(b, (wanted.get(b) ?? 0) + 1);
    for (const [l, found] of claims) if (found.length === 1 && wanted.get(found[0]!) === 1) take(l, found[0]!, guessed);
  };
  only(1, (l, b) => endsAlike(plain(l), plain(b)) && close(l.gross, b.total), false);
  only(1, (l, b) => endsAlike(plain(l), plain(b)), false);
  only(0, (l, b) => l.kind === 'order' && close(l.gross, b.total), true);
  return { pairs, used };
}

const URGENCY: Record<CheckStatus, number> = { not_paid: 0, cancelled: 1, amount: 2, no_bill: 3, ok: 4 };

/** Lines and orders may reach a day outside `from`..`to`, so that the edges pair up; only the days asked for come back. */
export function checkPayouts(input: { lines: readonly AppLine[]; bills: readonly KeyedOrder[]; covered: readonly Coverage[]; from: string; to: string }): CheckRow[] {
  const rows: CheckRow[] = [];
  const wanted = (d: string) => d >= input.from && d <= input.to;
  for (const { key: app } of DELIVERY_APPS) {
    const lines = input.lines.filter((l) => l.app === app && l.kind !== 'other');
    const bills = input.bills.filter((b) => b.app === app);
    const { pairs, used } = pairUp(lines, bills);
    for (const line of lines) {
      if (!wanted(line.date)) continue;
      const pair = pairs.get(line);
      if (line.kind === 'cancelled' && !pair) continue;
      const status: CheckStatus = !pair ? 'no_bill' : line.kind === 'cancelled' ? 'cancelled' : close(line.gross, pair.bill.total) ? 'ok' : 'amount';
      rows.push({ status, app, date: line.date, line, bill: pair?.bill ?? null, guessed: pair?.guessed ?? false });
    }
    for (const bill of bills) {
      if (used.has(bill) || !wanted(bill.date) || !input.covered.some((c) => c.app === app && bill.date >= c.from && bill.date <= c.to)) continue;
      rows.push({ status: 'not_paid', app, date: bill.date, line: null, bill, guessed: false });
    }
  }
  return rows.sort((a, b) => URGENCY[a.status] - URGENCY[b.status] || b.date.localeCompare(a.date));
}

export interface AppPayout {
  app: DeliveryApp;
  orders: number;
  gross: Satang;
  fee: Satang;
  /** Taken off orders besides commission: the shop's share of discounts, for one. */
  deducted: Satang;
  /** Ads and corrections: negative when the shop pays. */
  other: Satang;
  net: Satang;
  /** Commission with VAT, percent of sales; and what the branch's own rate comes to. */
  rate: number;
  agreed: number | null;
  /** The app keeps more than half a point above the agreed rate. */
  overcharged: boolean;
}

export function payoutTotals(lines: readonly AppLine[], rates: DeliveryRates): AppPayout[] {
  return DELIVERY_APPS.flatMap(({ key: app }) => {
    const mine = lines.filter((l) => l.app === app);
    if (mine.length === 0) return [];
    const orders = mine.filter((l) => l.kind === 'order');
    const gross = sum(orders.map((l) => l.gross));
    const fee = sum(orders.map((l) => l.fee));
    const net = sum(mine.map((l) => l.net));
    const other = sum(mine.filter((l) => l.kind !== 'order').map((l) => l.net));
    const rate = gross > 0 ? Math.round((fee / gross) * 1000) / 10 : 0;
    const agreed = rates[app] === undefined ? null : Math.round(rates[app] * 1.07 * 10) / 10;
    return [{ app, orders: orders.length, gross, fee, deducted: gross - fee - (net - other), other, net, rate, agreed, overcharged: agreed !== null && rate > agreed + 0.5 }];
  });
}

// Files for the accountant -----------------------------------------------------------------------------------------------

type Cell = string | number | null;
type Table = Cell[][];

export const CHECK_NAMES: Record<CheckStatus, string> = {
  not_paid: 'ไม่อยู่ในรายงานของแอป', cancelled: 'แอปยกเลิก แต่มีบิลรับเงิน', amount: 'ยอดไม่ตรง', no_bill: 'ไม่มีบิลที่รับเงินแล้ว', ok: 'ตรงกัน',
};

export const checkSheet = (rows: readonly CheckRow[]): Table => [
  ['ผล', 'แอป', 'วันที่', 'เลขในแอป', 'เลขที่คีย์', 'ยอดในแอป', 'ยอดบิล', 'ต่าง', 'ค่า GP รวม VAT', 'แอปโอน', 'จับคู่จาก'],
  ...rows.map(({ status, app, date, line, bill, guessed }) => [
    CHECK_NAMES[status], deliveryAppName(app), date, line?.ref ?? null, bill?.ref ?? null, line ? toBaht(line.gross) : null, bill ? toBaht(bill.total) : null,
    toBaht((line?.kind === 'cancelled' ? 0 : line?.gross ?? 0) - (bill?.total ?? 0)), line ? toBaht(line.fee) : null, line ? toBaht(line.net) : null,
    line && bill ? (guessed ? 'วันและยอด' : 'เลขออร์เดอร์') : null,
  ]),
];

/** Sales per app per day; `vat` says whether the shop's prices include it. */
function dailySales(lines: readonly AppLine[]) {
  const days = groupBy(lines.filter((l) => l.kind === 'order'), (l) => `${l.date}|${l.app}`);
  return [...days].sort(([a], [b]) => a.localeCompare(b)).flatMap(([, list]) => {
    const total = sum(list.map((l) => l.gross));
    return total > 0 ? [{ date: list[0]!.date, app: deliveryAppName(list[0]!.app), orders: list.length, total }] : [];
  });
}

/** Headings of FlowAccount's own-template import for cash sales (its help page lists them). */
export const flowAccountSales = (lines: readonly AppLine[]): Table => [
  ['วันที่เอกสาร', 'รายละเอียด', 'จำนวน', 'หน่วย', 'ราคาต่อหน่วย', 'ส่วนลด(บาท)', 'ชื่อลูกค้า', 'หมายเหตุ'],
  ...dailySales(lines).map((d) => [d.date, `ขายอาหารผ่าน ${d.app}`, 1, 'วัน', toBaht(d.total), 0, d.app, `${d.orders} ออร์เดอร์`]),
];

const PRICE = 'ราคารวมภาษี';
/** Named like the boxes on PEAK's receipt page, to copy into the file PEAK gives out. */
export const peakSales = (lines: readonly AppLine[], vat: boolean): Table => [
  ['วันที่เอกสาร', 'ลูกค้า', 'สินค้า/บริการ', 'จำนวน', 'ราคา/หน่วย', 'ประเภทราคา', 'ภาษี', 'หมายเหตุ'],
  ...dailySales(lines).map((d) => [d.date, d.app, `ขายอาหารผ่าน ${d.app}`, 1, toBaht(d.total), PRICE, vat ? '7%' : 'ไม่มีภาษี', `${d.orders} ออร์เดอร์`]),
];

/** What each app kept, a month at a time like its tax invoice. */
export function payoutExpenses(lines: readonly AppLine[]): Table {
  const months = groupBy(lines, (l) => `${l.date.slice(0, 7)}|${l.app}`);
  return [
    ['วันที่เอกสาร', 'ผู้รับเงิน/คู่ค้า', 'คำอธิบาย', 'จำนวน', 'ราคา/หน่วย', 'ประเภทราคา', 'ภาษี', 'หมายเหตุ'],
    ...[...months].sort(([a], [b]) => a.localeCompare(b)).flatMap(([, list]) => {
      const t = payoutTotals(list, {})[0]!;
      const app = deliveryAppName(t.app);
      const last = list.map((l) => l.date).sort().at(-1)!;
      const row = (what: string, amount: Satang, tax: string | null, note: string): Table => (amount > 0 ? [[last, app, what, 1, toBaht(amount), PRICE, tax, note]] : []);
      return [
        ...row(`ค่า GP ${app}`, t.fee, '7%', 'เทียบกับใบกำกับภาษีของแอปก่อนบันทึก'),
        ...row(`ส่วนลดที่ร้านออก ${app}`, t.deducted, null, 'ตรวจภาษีจากเอกสารของแอป'),
        ...row(`โฆษณาและรายการปรับปรุง ${app}`, -t.other, null, 'ตรวจภาษีจากเอกสารของแอป'),
      ];
    }),
  ];
}
