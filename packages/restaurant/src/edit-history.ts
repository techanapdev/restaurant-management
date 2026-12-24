import { baht, formatTHB } from './money';
import { orderRef } from './ticket';

/**
 * Edit history in words. The database decides what kind of change an audit row is
 * (`app.audit_event`, so filters and paging are right) and which fields may be shown;
 * these functions turn one such row into a Thai sentence and a before/after list.
 */

/** Kinds of change, in the order the filter lists them. Keys match `app.audit_event`. */
export const HISTORY_EVENTS = {
  bill_voided: 'ยกเลิกบิล',
  item_voided: 'ยกเลิกรายการอาหาร',
  item_changed: 'แก้จำนวนหรือราคาหลังสั่ง',
  discount: 'ส่วนลด แต้ม และโปรโมชัน',
  bill_changed: 'แก้บิลที่ปิดแล้ว',
  payment_changed: 'ยกเลิกหรือแก้การรับเงิน',
  drawer_difference: 'เงินในลิ้นชักไม่ตรง',
  cash_out: 'นำเงินออกจากลิ้นชัก',
  tax_invoice: 'ใบกำกับภาษี',
  credit_note: 'ใบลดหนี้',
  menu_price: 'แก้ราคาเมนู',
  staff_role: 'สิทธิ์และตำแหน่งพนักงาน',
} as const;
export type HistoryEvent = keyof typeof HISTORY_EVENTS;

/** What the page shows first: changes that move money or bills. */
export const MONEY_EVENTS = (Object.keys(HISTORY_EVENTS) as HistoryEvent[]).filter((e) => e !== 'menu_price' && e !== 'staff_role');

type Fields = Record<string, unknown>;

/** One change as `public.edit_history` returns it. Money is in baht, as stored. */
export interface HistoryRow {
  id: number;
  at: string;
  /** Usually a `HistoryEvent`; anything newer than this code still gets a plain description. */
  event: string;
  action: string;
  table: string;
  actorId: string | null;
  /** Null when the system did it. */
  actorName: string | null;
  /** Done by the setup team with the owner's permission. */
  setupTeam: boolean;
  /** The AI app it was done through, for the actor. */
  viaAi?: string | null;
  branchName: string | null;
  billId: string | null;
  tableLabel: string | null;
  /** The dish, person, document number or promotion the change is about. */
  subject: string | null;
  qty: number | null;
  roleName: string | null;
  amount: number | null;
  reason: string | null;
  /** Fields that changed, one side each. */
  before: Fields;
  after: Fields;
}

export interface FieldChange {
  key: string;
  label: string;
  /** Null when there was no value on that side. */
  before: string | null;
  after: string | null;
}

export interface HistoryEntry {
  title: string;
  changes: FieldChange[];
}

type Kind = 'money' | 'number' | 'text' | 'status' | 'method' | 'cash_kind' | 'role_kind' | 'time';

const FIELDS: Record<string, [label: string, kind: Kind]> = {
  status: ['สถานะ', 'status'],
  name: ['ชื่อ', 'text'],
  number: ['เลขที่', 'text'],
  invoice_number: ['ใบกำกับภาษีเดิม', 'text'],
  original_value: ['มูลค่าเดิมก่อน VAT', 'money'],
  qty: ['จำนวน', 'number'],
  unit_price: ['ราคาต่อหน่วย', 'money'],
  price: ['ราคาหน้าร้าน', 'money'],
  takeaway_price: ['ราคากลับบ้าน', 'money'],
  delivery_price: ['ราคาเดลิเวอรี', 'money'],
  price_adult: ['ราคาผู้ใหญ่', 'money'],
  price_child: ['ราคาเด็ก', 'money'],
  weekend_price_adult: ['ราคาผู้ใหญ่ วันหยุด', 'money'],
  weekend_price_child: ['ราคาเด็ก วันหยุด', 'money'],
  method: ['วิธีรับเงิน', 'method'],
  amount: ['จำนวนเงิน', 'money'],
  subtotal: ['ยอดก่อนส่วนลด', 'money'],
  discount: ['ส่วนลดรวม', 'money'],
  discount_reason: ['เหตุผลส่วนลด', 'text'],
  promotion_discount: ['ส่วนลดจากโปรโมชัน', 'money'],
  points_redeemed: ['แต้มที่ใช้', 'number'],
  points_discount: ['ส่วนลดจากแต้ม', 'money'],
  service_charge: ['ค่าบริการ', 'money'],
  vat: ['VAT', 'money'],
  total: ['ยอดสุทธิ', 'money'],
  void_reason: ['เหตุผลที่ยกเลิก', 'text'],
  refund_method: ['คืนเงินเป็น', 'method'],
  opening_float: ['เงินทอนตั้งต้น', 'money'],
  expected_cash: ['เงินที่ควรมี', 'money'],
  counted_cash: ['เงินที่นับได้', 'money'],
  difference: ['ส่วนต่าง', 'money'],
  note: ['หมายเหตุ', 'text'],
  kind: ['ประเภท', 'cash_kind'],
  reason: ['เหตุผล', 'text'],
  role_key: ['ตำแหน่ง', 'text'],
  starts_at: ['เริ่ม', 'time'],
  ends_at: ['สิ้นสุด', 'time'],
};

const STATUS: Record<string, string> = {
  open: 'ยังไม่ปิด', paid: 'ชำระแล้ว', voided: 'ยกเลิก',
  pending: 'รอดำเนินการ', confirmed: 'ยืนยันแล้ว', rejected: 'ไม่รับ',
  sent: 'ส่งครัวแล้ว', preparing: 'กำลังทำ', ready: 'พร้อมเสิร์ฟ', served: 'เสิร์ฟแล้ว',
};
const METHOD: Record<string, string> = { cash: 'เงินสด', promptpay: 'พร้อมเพย์', card: 'บัตร', transfer: 'โอนเงิน', other: 'อื่น ๆ' };
const CASH_KIND: Record<string, string> = { pay_in: 'นำเงินเข้า', pay_out: 'นำเงินออก' };
const ROLE_KIND: Record<string, string> = { permanent: 'ประจำ', loan: 'ยืมตัว' };

const money = (v: unknown) => formatTHB(baht(Number(v)));
const has = (v: unknown) => v !== null && v !== undefined && v !== '';

function show(kind: Kind, v: unknown): string | null {
  if (!has(v)) return null;
  const s = String(v);
  switch (kind) {
    case 'money': return Number.isFinite(Number(v)) ? money(v) : s;
    case 'number': return Number.isFinite(Number(v)) ? new Intl.NumberFormat('th-TH').format(Number(v)) : s;
    case 'status': return STATUS[s] ?? s;
    case 'method': return METHOD[s] ?? s;
    case 'cash_kind': return CASH_KIND[s] ?? s;
    case 'role_kind': return ROLE_KIND[s] ?? s;
    case 'time': return Number.isNaN(Date.parse(s)) ? s
      : new Date(s).toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Bangkok' });
    case 'text': return s;
  }
}

/** The fields that changed, named in Thai, in a fixed order. Fields without a name are left out. */
export function fieldChanges(row: Pick<HistoryRow, 'table' | 'before' | 'after'>): FieldChange[] {
  return Object.entries(FIELDS).flatMap(([key, [label, kind]]) => {
    if (!(key in row.before) && !(key in row.after)) return [];
    const as = key === 'kind' && row.table === 'role_assignments' ? 'role_kind' : kind;
    const before = show(as, row.before[key]);
    const after = show(as, row.after[key]);
    return before === after ? [] : [{ key, label, before, after }];
  });
}

/** Where on the floor: "บิล AB12 โต๊ะ T5"; null for changes that belong to neither. */
export function historyPlace(row: Pick<HistoryRow, 'billId' | 'tableLabel'>): string | null {
  const parts = [row.billId && `บิล ${orderRef(row.billId)}`, row.tableLabel].filter(has);
  return parts.length ? parts.join(' · ') : null;
}

export function describeHistory(row: HistoryRow): HistoryEntry {
  return { title: title(row), changes: fieldChanges(row) };
}

function title(r: HistoryRow): string {
  const subject = r.subject ?? '';
  switch (r.event) {
    case 'bill_voided': return 'ยกเลิกบิลที่ชำระแล้ว';
    case 'bill_changed': return 'แก้บิลที่ปิดแล้ว';
    case 'item_voided': return `ยกเลิก ${subject}${has(r.qty) ? ` ${r.qty} ที่` : ''}`;
    case 'item_changed': return itemChanged(r, subject);
    case 'discount': return discount(r);
    case 'payment_changed': return payment(r);
    case 'drawer_difference':
      return Number(r.amount) < 0 ? `ปิดลิ้นชัก เงินขาด ${money(-Number(r.amount))}` : `ปิดลิ้นชัก เงินเกิน ${money(r.amount)}`;
    case 'cash_out': return 'นำเงินออกจากลิ้นชัก';
    case 'tax_invoice': return document(r, 'ใบกำกับภาษี');
    case 'credit_note': return document(r, 'ใบลดหนี้');
    case 'menu_price': return price(r, subject);
    case 'staff_role': return role(r, subject);
    default: return 'แก้ไขข้อมูล';
  }
}

function itemChanged(r: HistoryRow, subject: string): string {
  if (r.action === 'delete') return `ลบ ${subject} ออกจากออเดอร์`;
  if ('qty' in r.after && 'unit_price' in r.after) return `แก้จำนวนและราคา ${subject}`;
  return 'qty' in r.after
    ? `แก้จำนวน ${subject} จาก ${r.before.qty} เป็น ${r.after.qty}`
    : `แก้ราคา ${subject} จาก ${money(r.before.unit_price)} เป็น ${money(r.after.unit_price)}`;
}

function discount(r: HistoryRow): string {
  const before = Number(r.before.discount ?? 0);
  const after = Number(r.after.discount ?? 0);
  // `subject` is set only when the promotion itself changed.
  if (r.subject) return Number(r.after.promotion_discount ?? 0) >= Number(r.before.promotion_discount ?? 0) && after >= before
    ? `ใช้โปรโมชัน “${r.subject}”` : `เอาโปรโมชัน “${r.subject}” ออก`;
  if ('points_redeemed' in r.after) {
    const points = Number(r.after.points_redeemed ?? 0);
    return points > 0 ? `ใช้แต้ม ${new Intl.NumberFormat('th-TH').format(points)} แต้มเป็นส่วนลด` : 'ยกเลิกการใช้แต้ม';
  }
  if (!('discount' in r.after)) return 'เปลี่ยนชื่อหรือเหตุผลของส่วนลด';
  if (before === 0) return 'ให้ส่วนลด';
  if (after === 0) return 'เอาส่วนลดออก';
  return `เปลี่ยนส่วนลดจาก ${money(before)} เป็น ${money(after)}`;
}

function payment(r: HistoryRow): string {
  if (r.action === 'delete') return 'ลบการรับเงิน';
  if (r.after.status === 'rejected') return r.before.status === 'confirmed' ? 'ยกเลิกการรับเงินที่ยืนยันแล้ว' : 'ไม่รับการชำระเงินที่รอยืนยัน';
  if ('amount' in r.after) return `แก้ยอดรับเงินจาก ${money(r.before.amount)} เป็น ${money(r.after.amount)}`;
  return 'แก้การรับเงิน';
}

function document(r: HistoryRow, what: string): string {
  const verb = r.action === 'insert' ? 'ออก' : r.action === 'delete' ? 'ลบ' : 'แก้';
  return [`${verb}${what}`, r.subject].filter(has).join(' ');
}

function price(r: HistoryRow, subject: string): string {
  const branchOnly = r.table === 'menu_item_branch_overrides' || r.table === 'buffet_package_branch_prices';
  if (branchOnly && r.action === 'insert') return `ตั้งราคาเฉพาะสาขาของ ${subject}`;
  if (branchOnly && r.action === 'delete') return `เลิกใช้ราคาเฉพาะสาขาของ ${subject}`;
  const changed = fieldChanges(r).filter((c) => c.key.includes('price'));
  const only = changed.length === 1 ? changed[0]! : null;
  const what = branchOnly ? 'แก้ราคาเฉพาะสาขาของ' : 'แก้ราคา';
  return only?.before && only.after ? `${what} ${subject} จาก ${only.before} เป็น ${only.after}` : `${what} ${subject}`;
}

function role(r: HistoryRow, subject: string): string {
  const as = r.roleName ? ` (${r.roleName})` : '';
  if (r.action === 'insert') return `ให้สิทธิ์ ${subject}${as}`;
  if (r.action === 'delete') return `ลบสิทธิ์ ${subject}${as}`;
  if ('role_key' in r.after) return `เปลี่ยนตำแหน่ง ${subject} จาก ${r.before.role_key} เป็น ${r.after.role_key}`;
  return has(r.after.ends_at) ? `กำหนดวันสิ้นสุดสิทธิ์ ${subject}${as}` : `แก้สิทธิ์ ${subject}${as}`;
}
