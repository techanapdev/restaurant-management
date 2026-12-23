import { describe, expect, it } from 'vitest';
import { computeBill, type BillPolicy, type VatMode } from './billing';
import type { SyncOrder } from './offline';
import {
  deviceBlock, formatOfflineSlip, isUnsynced, offlineBill, offlineDiscount, paymentsToSend, SNAPSHOT_MAX_AGE_MS, syncOfflinePayments, tableBlock,
  withDeviceOrders, type OfflineLine, type OfflinePayment, type OfflinePaymentStore, type OfflineSnapshot, type OfflineTable, type StoredOfflinePayment,
} from './offline-cash';
import { displayWidth } from './ticket';

const line = (qty: number, unitPrice: number, itemId: string | null = `i${qty}-${unitPrice}`): OfflineLine =>
  ({ itemId, name: 'ข้าว', qty, unitPrice, amount: qty * unitPrice });
const table = (over: Partial<OfflineTable> = {}): OfflineTable =>
  ({ id: 's1', label: 'T1', atTable: true, openBills: 0, hasPayments: false, inReview: false, discount: null, buffet: null, lines: [line(2, 5000)], ...over });
const NO_DISCOUNT = { preset: null, manual: 0, promotion: null, points: false };
const order = (id: string, session: string | null, items = [{ id: `${id}-1`, qty: 1, unit_price: 45.5 }] as SyncOrder['items']): SyncOrder => ({
  order: { id, tenant_id: 't', branch_id: 'b', session_id: session, channel: session ? 'dine_in' : 'takeaway', client_created_at: '2026-12-22T05:00:00Z' },
  items: items.map((i) => ({ ...i, name: 'ชา' })),
});
const NOW = Date.parse('2026-12-22T05:30:00Z');
const snapshot = (over: Partial<OfflineSnapshot> = {}): OfflineSnapshot => ({
  userId: 'u', tenantId: 't', branchId: 'b', shopName: 'ร้าน', branchName: 'สาขา', savedAt: NOW - 60_000,
  policy: { vatMode: 'inclusive', vatRate: 0.07, serviceChargeRate: 0 }, acceptsCash: true, drawer: { id: 'd', openedAt: '' }, tables: [], ...over,
});
const none = { paid: new Set<string>(), refused: new Set<string>() };

describe('withDeviceOrders', () => {
  it('adds waiting orders to their table and counter orders as their own party', () => {
    const [t1, counter] = withDeviceOrders([table()], [order('o1', 's1'), order('00000000-0000-0000-0000-00000000ab12', null)]);
    expect(t1!.lines).toHaveLength(2);
    expect(offlineBill(t1!, snapshot().policy).total).toBe(14550);
    expect(counter).toMatchObject({ label: 'กลับบ้าน #AB12', atTable: false, lines: [{ amount: 4550 }] });
  });
  it('does not add an item twice, change its input, or invent an unknown table', () => {
    const t = table({ lines: [line(1, 4550, 'o1-1')] });
    expect(withDeviceOrders([t], [order('o1', 's1'), order('o1', 's1')])[0]!.lines).toHaveLength(1);
    expect(withDeviceOrders([t], [order('o2', 'gone')])).toHaveLength(1);
    withDeviceOrders([t], [order('o3', 's1')]);
    expect(t.lines).toHaveLength(1);
  });
  it('leaves out dishes the buffet includes, and stops when their options cost extra', () => {
    const buffet = { overtime: false, leftover: false, includedItemIds: ['pork'] };
    const item = { id: 'x', menu_item_id: 'pork', qty: 1, unit_price: 90 } as SyncOrder['items'][number];
    const plain = withDeviceOrders([table({ buffet })], [order('o', 's1', [item])])[0]!;
    expect(plain.lines).toHaveLength(1);
    expect(tableBlock(plain, none)).toBeNull();
    expect(tableBlock(withDeviceOrders([table({ buffet })], [order('o', 's1', [{ ...item, modifiers: ['m'] }])])[0]!, none)).toBe('unpriced');
  });
});

describe('what may be taken offline', () => {
  it('needs a recent snapshot of this user, cash and an open drawer', () => {
    expect(deviceBlock(snapshot(), 'u', NOW)).toBeNull();
    expect(deviceBlock(null, 'u', NOW)).toBe('no_snapshot');
    expect(deviceBlock(snapshot(), 'someone', NOW)).toBe('other_user');
    expect(deviceBlock(snapshot({ savedAt: NOW - SNAPSHOT_MAX_AGE_MS - 1 }), 'u', NOW)).toBe('expired');
    expect(deviceBlock(snapshot({ savedAt: NOW + 3_600_000 }), 'u', NOW)).toBe('expired');
    expect(deviceBlock(snapshot({ acceptsCash: false }), 'u', NOW)).toBe('no_cash');
    expect(deviceBlock(snapshot({ drawer: null }), 'u', NOW)).toBe('no_drawer');
  });
  it('refuses tables it cannot compute safely', () => {
    const buffet = { overtime: false, leftover: false, includedItemIds: [] };
    expect(tableBlock(table(), none)).toBeNull();
    expect(tableBlock(table(), { ...none, paid: new Set(['s1']) })).toBe('paid_here');
    expect(tableBlock(table(), { ...none, refused: new Set(['s1']) })).toBe('refused_order');
    expect(tableBlock(table({ inReview: true }), none)).toBe('in_review');
    expect(tableBlock(table({ hasPayments: true }), none)).toBe('has_payments');
    expect(tableBlock(table({ openBills: 2 }), none)).toBe('split_bills');
    expect(tableBlock(table({ discount: { ...NO_DISCOUNT, points: true } }), none)).toBe('points');
    expect(tableBlock(table({ buffet: { ...buffet, overtime: true } }), none)).toBe('overtime');
    expect(tableBlock(table({ buffet: { ...buffet, leftover: true } }), none)).toBe('leftover');
    expect(tableBlock(table({ buffet }), none)).toBeNull();
    expect(tableBlock(table({ lines: [{ ...line(1, 100), amount: 99 }] }), none)).toBe('uneven');
    expect(tableBlock(table({ lines: [] }), none)).toBe('empty');
    const promotion = { kind: 'amount', value: 1000, maxDiscount: null, minSubtotal: 10001 };
    expect(tableBlock(table({ discount: { ...NO_DISCOUNT, promotion } }), none)).toBe('promotion_minimum');
  });
});

describe('offlineBill', () => {
  it('matches computeBill for every VAT mode, service charge and discount', () => {
    const lines = [line(3, 3333), line(1, 12950), line(2, 8905)];
    const subtotal = 3 * 3333 + 12950 + 2 * 8905;
    for (const vatMode of ['none', 'inclusive', 'exclusive'] as VatMode[]) {
      for (const serviceChargeRate of [0, 0.05, 0.1]) {
        for (const manual of [0, 1234, subtotal]) {
          const policy: BillPolicy = { vatMode, vatRate: 0.07, serviceChargeRate };
          expect(offlineBill(table({ lines, discount: { ...NO_DISCOUNT, manual } }), policy)).toEqual(computeBill(lines, policy, manual));
        }
      }
    }
  });
  it('works out applied discounts again when items were added', () => {
    const percent = { kind: 'percent', value: 10 };
    const promotion = { ...percent, maxDiscount: 1500, minSubtotal: 5000 };
    expect(offlineDiscount({ ...NO_DISCOUNT, preset: percent }, 12345)).toBe(1235);
    expect(offlineDiscount({ ...NO_DISCOUNT, preset: { kind: 'amount', value: 9000 } }, 5000)).toBe(5000);
    expect(offlineDiscount({ ...NO_DISCOUNT, promotion }, 10000)).toBe(1000);
    expect(offlineDiscount({ ...NO_DISCOUNT, promotion }, 20000)).toBe(1500);
    expect(offlineDiscount({ ...NO_DISCOUNT, promotion }, 4999)).toBe(0);
    expect(offlineDiscount({ ...NO_DISCOUNT, promotion, manual: 9500 }, 10000)).toBe(10000);
  });
});

const payment = (id: string, over: Partial<StoredOfflinePayment> = {}): StoredOfflinePayment => ({
  id, tenantId: 't', branchId: 'b', sessionId: `s-${id}`, label: 'T1', drawerId: 'd', total: 10000, tendered: 50000, takenBy: 'u',
  takenAt: `2026-12-22T05:0${id}:00.000Z`, lines: [line(2, 5000)], state: 'waiting', ...over,
});
class MemoryStore implements OfflinePaymentStore {
  constructor(readonly rows: StoredOfflinePayment[]) {}
  async add(p: OfflinePayment) {
    this.rows.push({ ...p, state: 'waiting' });
    return true;
  }
  async all() {
    return this.rows;
  }
  async mark(id: string, state: StoredOfflinePayment['state'], problem?: string) {
    Object.assign(this.rows.find((r) => r.id === id)!, { state, problem });
  }
}
class HttpError extends Error {
  constructor(readonly status: number | null) {
    super(`status ${status}`);
  }
}
const statusOf = (e: unknown) => (e instanceof HttpError ? e.status : null);

describe('sending payments', () => {
  it('goes oldest first and waits for the table’s own orders only', () => {
    const list = [payment('3'), payment('1'), payment('2', { sessionId: 's2' }), payment('4', { state: 'settled' }), payment('5', { state: 'failed' })];
    expect(paymentsToSend(list, [order('o', 's2')], false).map((p) => p.id)).toEqual(['1', '3']);
    expect(paymentsToSend(list, [], true).map((p) => p.id)).toEqual(['1', '2', '3', '5']);
    expect(paymentsToSend([payment('1', { sessionId: 'counter' })], [order('counter', null)], false)).toEqual([]);
  });
  it('keeps everything when the server cannot be reached or the session ended', async () => {
    for (const [status, stoppedBy] of [[null, 'retry'], [503, 'retry'], [401, 'reauth']] as const) {
      const store = new MemoryStore([payment('1'), payment('2')]);
      const r = await syncOfflinePayments(store, async () => { throw new HttpError(status); }, async () => [], statusOf);
      expect(r).toEqual({ sent: 0, review: 0, stoppedBy });
      expect(store.rows.map((p) => p.state)).toEqual(['waiting', 'waiting']);
    }
  });
  it('sets a refused one aside without losing it or blocking the rest, and sends it again on request', async () => {
    const store = new MemoryStore([payment('1'), payment('2'), payment('3')]);
    const send = async (p: OfflinePayment) => {
      if (p.id === '1') throw new HttpError(403);
      return { status: p.id === '2' ? 'needs_review' : 'settled' };
    };
    expect(await syncOfflinePayments(store, send, async () => [], statusOf)).toEqual({ sent: 2, review: 1, stoppedBy: null });
    expect(store.rows.map((p) => p.state)).toEqual(['failed', 'review', 'settled']);
    expect(store.rows.filter(isUnsynced).map((p) => p.id)).toEqual(['1']);
    await syncOfflinePayments(store, async () => ({ status: 'settled' }), async () => [], statusOf, true);
    expect(store.rows[0]!.state).toBe('settled');
  });
});

describe('formatOfflineSlip', () => {
  it('says it is temporary, shows the change and fits the paper', () => {
    const p = payment('1');
    const policy = snapshot().policy;
    const slip = formatOfflineSlip(p, { shopName: 'ร้าน', branchName: 'สาขา', policy, totals: computeBill(p.lines, policy) });
    expect(slip).toContain('ใบรับเงินชั่วคราว (ออฟไลน์)');
    expect(slip).toContain('ไม่ใช่ใบเสร็จรับเงิน');
    expect(slip).toMatch(/เงินทอน +400\.00/);
    for (const l of slip.split('\n')) expect(displayWidth(l)).toBeLessThanOrEqual(32);
  });
});
