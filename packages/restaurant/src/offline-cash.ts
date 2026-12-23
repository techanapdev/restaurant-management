import { computeBill, lineAmount, type BillPolicy, type BillTotals } from './billing';
import { baht, formatTHB, roundSatang, type Satang } from './money';
import { classifySyncFailure, type SyncFailure, type SyncOrder } from './offline';
import { center, displayWidth, orderRef, pad } from './ticket';

/*
 * Taking cash while the internet is down: which tables can be billed from the
 * device's last snapshot, for how much, and in what order the payments go up
 * afterwards. The database computes everything again; a difference goes to a
 * manager, so these rules refuse whatever the device can't know for sure.
 */

/** A snapshot older than this is not used to bill anyone. */
export const SNAPSHOT_MAX_AGE_MS = 12 * 3_600_000;

export interface OfflineLine {
  /** The order item; null for charges per head. */
  itemId: string | null;
  name: string;
  qty: number;
  unitPrice: Satang;
  /** What the server has for this line. */
  amount: Satang;
}

type Rule = { kind: string; value: number };

export interface OfflineTable {
  /** Table session id (for a counter order, the order's id). */
  id: string;
  label: string;
  atTable: boolean;
  openBills: number;
  hasPayments: boolean;
  /** Cash was already taken for it offline and waits for a manager. */
  inReview: boolean;
  /** Discounts already on the unpaid bill. Percent values are percents, amounts satang. */
  discount: {
    preset: Rule | null;
    manual: Satang;
    promotion: (Rule & { maxDiscount: Satang | null; minSubtotal: Satang }) | null;
    points: boolean;
  } | null;
  buffet: { overtime: boolean; leftover: boolean; includedItemIds: string[] } | null;
  lines: OfflineLine[];
  /** Has an item whose price only the server knows. */
  unpriced?: boolean;
}

export interface OfflineSnapshot {
  /** Who was signed in when it was saved. */
  userId: string;
  tenantId: string;
  branchId: string;
  shopName: string;
  branchName: string;
  /** Device clock (ms) when it was saved. */
  savedAt: number;
  policy: BillPolicy;
  acceptsCash: boolean;
  drawer: { id: string; openedAt: string } | null;
  tables: OfflineTable[];
}

/** Why cash can't be taken offline: for the whole device, or for one table. */
export type OfflineBlock =
  | 'no_snapshot' | 'other_user' | 'expired' | 'no_cash' | 'no_drawer'
  | 'paid_here' | 'refused_order' | 'in_review' | 'has_payments' | 'split_bills' | 'points' | 'promotion_minimum'
  | 'overtime' | 'leftover' | 'uneven' | 'unpriced' | 'empty';

export const OFFLINE_BLOCK_TEXT: Record<OfflineBlock, string> = {
  no_snapshot: 'เครื่องนี้ยังไม่มีข้อมูลโต๊ะ ต้องเปิดหน้า POS หรือผังโต๊ะตอนมีเน็ตก่อน',
  other_user: 'ข้อมูลในเครื่องเป็นของผู้ใช้คนก่อน ต้องต่อเน็ตเพื่อโหลดใหม่',
  expired: 'ข้อมูลโต๊ะในเครื่องเก่าเกินไป ต้องต่อเน็ตเพื่อโหลดใหม่',
  no_cash: 'สาขานี้ไม่รับเงินสด',
  no_drawer: 'ยังไม่ได้เปิดลิ้นชักก่อนเน็ตหลุด จึงรับเงินสดแบบออฟไลน์ไม่ได้',
  paid_here: 'รับเงินบนเครื่องนี้แล้ว',
  refused_order: 'มีออร์เดอร์ที่ระบบไม่รับ ต้องจัดการออร์เดอร์นั้นก่อน',
  in_review: 'รับเงินสดออฟไลน์ไปแล้ว รอผู้จัดการตรวจ',
  has_payments: 'ชำระบางส่วนไปแล้ว รับส่วนที่เหลือได้เมื่อมีเน็ต',
  split_bills: 'แยกบิลไว้ รับเงินได้เมื่อมีเน็ต',
  points: 'ใช้แต้มในบิลนี้ รับเงินได้เมื่อมีเน็ต',
  promotion_minimum: 'ยอดไม่ถึงขั้นต่ำของโปรโมชันในบิล รับเงินได้เมื่อมีเน็ต',
  overtime: 'บุฟเฟต์นี้มีค่าเกินเวลา คิดเงินได้เมื่อมีเน็ต',
  leftover: 'บุฟเฟต์นี้มีค่าอาหารเหลือ คิดเงินได้เมื่อมีเน็ต',
  uneven: 'บิลนี้เคยแยกยอด คิดเงินได้เมื่อมีเน็ต',
  unpriced: 'มีตัวเลือกเสริมของเมนูในบุฟเฟต์ คิดเงินได้เมื่อมีเน็ต',
  empty: 'ยังไม่มีรายการให้คิดเงิน',
};

const COUNTER_LABEL: Partial<Record<SyncOrder['order']['channel'], string>> = { delivery: 'เดลิเวอรี', line: 'LINE', dine_in: 'ทานที่ร้าน' };

/** The party an order belongs to: its table, or itself at the counter. */
export const partyOf = (o: SyncOrder): string => o.order.session_id ?? o.order.id;

/**
 * The snapshot's tables with this device's own orders added: those still
 * waiting to upload, and those uploaded after the snapshot was saved. An item
 * the snapshot already has is not added twice.
 */
export function withDeviceOrders(tables: readonly OfflineTable[], orders: readonly SyncOrder[]): OfflineTable[] {
  const out = new Map(tables.map((t) => [t.id, { ...t, lines: [...t.lines] }]));
  const known = new Set(tables.flatMap((t) => t.lines.map((l) => l.itemId)));
  for (const o of orders) {
    const id = partyOf(o);
    let table = out.get(id);
    if (!table) {
      // An order for a table the snapshot doesn't have: the table was closed or opened since. Not ours to guess.
      if (o.order.session_id && o.order.session_id !== o.order.id) continue;
      table = {
        id, label: `${COUNTER_LABEL[o.order.channel] ?? 'กลับบ้าน'} #${orderRef(o.order.id)}`, atTable: false,
        openBills: 0, hasPayments: false, inReview: false, discount: null, buffet: null, lines: [],
      };
      out.set(id, table);
    }
    for (const i of o.items) {
      if (known.has(i.id)) continue;
      known.add(i.id);
      // A dish in the buffet is free, and what its options cost isn't on the order: the server decides.
      if (i.menu_item_id && table.buffet?.includedItemIds.includes(i.menu_item_id)) {
        if (i.modifiers?.length) table.unpriced = true;
        continue;
      }
      const line = { qty: i.qty, unitPrice: baht(i.unit_price) };
      table.lines.push({ itemId: i.id, name: i.name, ...line, amount: lineAmount(line) });
    }
  }
  return [...out.values()];
}

/** Why this device can't take cash offline at all right now, or null when it can. */
export function deviceBlock(s: OfflineSnapshot | null, userId: string, now: number): OfflineBlock | null {
  if (!s) return 'no_snapshot';
  if (s.userId !== userId) return 'other_user';
  // Saved "in the future": the clock was moved, so its age is unknown.
  if (now - s.savedAt > SNAPSHOT_MAX_AGE_MS || s.savedAt - now > 5 * 60_000) return 'expired';
  if (!s.acceptsCash) return 'no_cash';
  if (!s.drawer) return 'no_drawer';
  return null;
}

/** Why this table can't be billed offline, or null when it can. */
export function tableBlock(t: OfflineTable, device: { paid: ReadonlySet<string>; refused: ReadonlySet<string> }): OfflineBlock | null {
  if (device.paid.has(t.id)) return 'paid_here';
  if (device.refused.has(t.id)) return 'refused_order';
  if (t.inReview) return 'in_review';
  if (t.hasPayments) return 'has_payments';
  if (t.openBills > 1) return 'split_bills';
  if (t.discount?.points) return 'points';
  if (t.buffet?.overtime) return 'overtime';
  if (t.buffet?.leftover) return 'leftover';
  if (t.unpriced) return 'unpriced';
  if (t.lines.some((l) => lineAmount(l) !== l.amount)) return 'uneven';
  const subtotal = t.lines.reduce((s, l) => s + l.amount, 0);
  if (t.discount?.promotion && subtotal < t.discount.promotion.minSubtotal) return 'promotion_minimum';
  if (subtotal <= 0) return 'empty';
  return null;
}

const ruleAmount = (r: Rule, subtotal: Satang): Satang =>
  r.kind === 'percent' ? roundSatang((subtotal * r.value) / 100) : Math.min(r.value, subtotal);

/** The discount already on the bill, for what is on it now (mirrors app.recalc_bill). */
export function offlineDiscount(d: OfflineTable['discount'], subtotal: Satang): Satang {
  if (!d) return 0;
  const p = d.promotion;
  const promotion = p && subtotal >= p.minSubtotal ? Math.min(ruleAmount(p, subtotal), p.maxDiscount ?? subtotal, subtotal) : 0;
  const other = d.preset ? ruleAmount(d.preset, subtotal) : d.manual;
  return Math.min(promotion + other, subtotal);
}

/** The table's bill, by the same rules as online. */
export function offlineBill(t: Pick<OfflineTable, 'lines' | 'discount'>, policy: BillPolicy): BillTotals {
  const subtotal = t.lines.reduce((s, l) => s + lineAmount(l), 0);
  return computeBill(t.lines, policy, offlineDiscount(t.discount, subtotal));
}

/** Cash taken offline, waiting on the device. Its id is the idempotency key. */
export interface OfflinePayment {
  id: string;
  tenantId: string;
  branchId: string;
  sessionId: string;
  label: string;
  drawerId: string;
  total: Satang;
  tendered: Satang;
  takenBy: string;
  /** Device clock, ISO. */
  takenAt: string;
  lines: OfflineLine[];
}

/**
 * - waiting: not sent yet
 * - failed:  the server refused to take it from this person (not signed in to this branch, no permission)
 * - review:  the server has it, a manager must look
 * - settled: done; kept until a newer snapshot no longer shows the table
 */
export type OfflinePaymentState = 'waiting' | 'failed' | 'review' | 'settled';

export interface StoredOfflinePayment extends OfflinePayment {
  state: OfflinePaymentState;
  problem?: string;
}

/** Not on the server yet: the only record that this cash was taken. */
export const isUnsynced = (p: Pick<StoredOfflinePayment, 'state'>): boolean => p.state === 'waiting' || p.state === 'failed';

/**
 * Payments to send now, oldest first. One whose table still has orders waiting
 * on this device stays until they are up. An order the server refused does not
 * hold it: the payment goes up without it and lands with a manager.
 */
export function paymentsToSend(payments: readonly StoredOfflinePayment[], waitingOrders: readonly SyncOrder[], retryFailed: boolean): StoredOfflinePayment[] {
  const held = new Set(waitingOrders.map(partyOf));
  return payments
    .filter((p) => (p.state === 'waiting' || (retryFailed && p.state === 'failed')) && !held.has(p.sessionId))
    .sort((a, b) => a.takenAt.localeCompare(b.takenAt) || a.id.localeCompare(b.id));
}

export interface OfflinePaymentStore {
  /** Stores it unless this device already took cash for the same table; false then. */
  add(p: OfflinePayment): Promise<boolean>;
  all(): Promise<StoredOfflinePayment[]>;
  mark(id: string, state: OfflinePaymentState, problem?: string): Promise<void>;
}

/** Send what can go. Stops when the server can't be reached; nothing is ever removed here. */
export async function syncOfflinePayments(
  store: OfflinePaymentStore,
  send: (p: OfflinePayment) => Promise<{ status: string }>,
  waitingOrders: () => Promise<SyncOrder[]>,
  statusOf: (err: unknown) => number | null,
  retryFailed = false,
): Promise<{ sent: number; review: number; stoppedBy: Exclude<SyncFailure, 'reject'> | null }> {
  const result = { sent: 0, review: 0, stoppedBy: null as Exclude<SyncFailure, 'reject'> | null };
  for (const p of paymentsToSend(await store.all(), await waitingOrders(), retryFailed)) {
    try {
      const { status } = await send(p);
      await store.mark(p.id, status === 'needs_review' ? 'review' : 'settled');
      result.sent += 1;
      if (status === 'needs_review') result.review += 1;
    } catch (err) {
      const kind = classifySyncFailure(statusOf(err));
      if (kind !== 'reject') return { ...result, stoppedBy: kind };
      await store.mark(p.id, 'failed', err instanceof Error ? err.message : String(err));
    }
  }
  return result;
}

const money = (s: Satang) => formatTHB(s).replace('฿', '');

/** The slip handed over offline: clearly temporary, with no receipt number. */
export function formatOfflineSlip(
  p: Pick<OfflinePayment, 'label' | 'total' | 'tendered' | 'takenAt' | 'lines'>,
  shop: { shopName: string; branchName: string; policy: BillPolicy; totals: BillTotals },
  width = 32,
): string {
  const rule = '-'.repeat(width);
  const time = new Date(p.takenAt).toLocaleString('th-TH', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Bangkok' });
  const t = shop.totals;
  const out = [
    center('ใบรับเงินชั่วคราว (ออฟไลน์)', width), center('ไม่ใช่ใบเสร็จรับเงิน', width), rule,
    center(shop.shopName, width), center(shop.branchName, width), pad(p.label, time, width), rule,
  ];
  for (const l of p.lines) {
    const label = `${l.qty} ${l.name}`;
    const amount = money(l.amount);
    if (displayWidth(label) + 1 + amount.length <= width) out.push(pad(label, amount, width));
    else out.push(label, pad('', amount, width));
  }
  out.push(rule, pad('รวม', money(t.subtotal), width));
  if (t.discount > 0) out.push(pad('ส่วนลด', `-${money(t.discount)}`, width));
  if (t.serviceCharge > 0) out.push(pad('ค่าบริการ', money(t.serviceCharge), width));
  if (shop.policy.vatMode === 'exclusive') out.push(pad('VAT', money(t.vat), width));
  out.push(pad('ยอดสุทธิ', money(p.total), width), rule, pad('เงินสด', money(p.tendered), width), pad('เงินทอน', money(p.tendered - p.total), width));
  out.push(rule, center('ขอใบเสร็จได้ที่ร้านเมื่อระบบออนไลน์', width));
  return out.join('\n');
}
