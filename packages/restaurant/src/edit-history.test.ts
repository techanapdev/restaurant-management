import { describe, expect, it } from 'vitest';
import { describeHistory, fieldChanges, historyPlace, HISTORY_EVENTS, MONEY_EVENTS, type HistoryRow } from './edit-history';

const row = (r: Partial<HistoryRow>): HistoryRow => ({
  id: 1, at: '2026-12-22T05:30:00Z', event: 'bill_voided', action: 'update', table: 'bills', actorId: null, actorName: null, setupTeam: false,
  branchName: null, billId: null, tableLabel: null, subject: null, qty: null, roleName: null, amount: null, reason: null, before: {}, after: {}, ...r,
});
const title = (r: Partial<HistoryRow>) => describeHistory(row(r)).title;

describe('describeHistory', () => {
  it('says what happened to a bill or item', () => {
    expect(title({})).toBe('ยกเลิกบิลที่ชำระแล้ว');
    expect(title({ event: 'item_voided', table: 'order_items', subject: 'ข้าวมันไก่', qty: 2 })).toBe('ยกเลิก ข้าวมันไก่ 2 ที่');
    expect(title({ event: 'item_changed', table: 'order_items', subject: 'ข้าวมันไก่', before: { qty: 3 }, after: { qty: 1 } })).toBe('แก้จำนวน ข้าวมันไก่ จาก 3 เป็น 1');
    expect(title({ event: 'item_changed', table: 'order_items', subject: 'ข้าวมันไก่', before: { unit_price: 100 }, after: { unit_price: 80 } })).toBe('แก้ราคา ข้าวมันไก่ จาก ฿100.00 เป็น ฿80.00');
  });

  it('tells giving, changing and removing a discount apart', () => {
    const d = (before: object, after: object, subject: string | null = null) =>
      title({ event: 'discount', subject, before: { ...before }, after: { ...after } });
    expect(d({ discount: 0 }, { discount: 20 })).toBe('ให้ส่วนลด');
    expect(d({ discount: 20 }, { discount: 0 })).toBe('เอาส่วนลดออก');
    expect(d({ discount: 20 }, { discount: 50 })).toBe('เปลี่ยนส่วนลดจาก ฿20.00 เป็น ฿50.00');
    expect(d({ discount: 0, promotion_discount: 0 }, { discount: 50, promotion_discount: 50 }, 'คูปอง 50')).toBe('ใช้โปรโมชัน “คูปอง 50”');
    expect(d({ discount: 50, promotion_discount: 50 }, { discount: 0, promotion_discount: 0 }, 'คูปอง 50')).toBe('เอาโปรโมชัน “คูปอง 50” ออก');
    expect(d({ discount: 0, points_redeemed: 0 }, { discount: 15, points_redeemed: 1500 })).toBe('ใช้แต้ม 1,500 แต้มเป็นส่วนลด');
    expect(d({ discount: 15, points_redeemed: 15 }, { discount: 0, points_redeemed: 0 })).toBe('ยกเลิกการใช้แต้ม');
  });

  it('covers payments, the drawer and documents', () => {
    expect(title({ event: 'payment_changed', table: 'payments', before: { status: 'pending' }, after: { status: 'rejected' } })).toBe('ไม่รับการชำระเงินที่รอยืนยัน');
    expect(title({ event: 'drawer_difference', table: 'cash_drawer_sessions', amount: -40 })).toBe('ปิดลิ้นชัก เงินขาด ฿40.00');
    expect(title({ event: 'drawer_difference', table: 'cash_drawer_sessions', amount: 5.5 })).toBe('ปิดลิ้นชัก เงินเกิน ฿5.50');
    expect(title({ event: 'tax_invoice', table: 'tax_invoices', action: 'insert', subject: 'TI-1' })).toBe('ออกใบกำกับภาษี TI-1');
    expect(title({ event: 'credit_note', table: 'credit_notes', action: 'insert' })).toBe('ออกใบลดหนี้');
  });

  it('covers prices and roles', () => {
    expect(title({ event: 'menu_price', table: 'menu_items', subject: 'ชาเย็น', before: { price: 40 }, after: { price: 45 } })).toBe('แก้ราคา ชาเย็น จาก ฿40.00 เป็น ฿45.00');
    expect(title({ event: 'menu_price', table: 'menu_item_branch_overrides', action: 'insert', subject: 'ชาเย็น', after: { price: 45 } })).toBe('ตั้งราคาเฉพาะสาขาของ ชาเย็น');
    expect(title({ event: 'staff_role', table: 'role_assignments', action: 'insert', subject: 'แป้ง', roleName: 'แคชเชียร์' })).toBe('ให้สิทธิ์ แป้ง (แคชเชียร์)');
    expect(title({ event: 'staff_role', table: 'role_assignments', subject: 'แป้ง', roleName: 'แคชเชียร์', before: { ends_at: null }, after: { ends_at: '2026-12-22T05:30:00Z' } })).toBe('กำหนดวันสิ้นสุดสิทธิ์ แป้ง (แคชเชียร์)');
  });

  it('still says something about a kind it does not know', () => {
    expect(describeHistory(row({ event: 'something_new', table: 'new_table', after: { secret_code: 'x', total: 10 } }))).toEqual({
      title: 'แก้ไขข้อมูล', changes: [{ key: 'total', label: 'ยอดสุทธิ', before: null, after: '฿10.00' }],
    });
  });
});

describe('fieldChanges', () => {
  it('names fields and values in Thai, and drops ones that read the same', () => {
    expect(fieldChanges({ table: 'bills', before: { status: 'paid', refund_method: null, total: '10' }, after: { status: 'voided', refund_method: 'cash', total: 10 } })).toEqual([
      { key: 'status', label: 'สถานะ', before: 'ชำระแล้ว', after: 'ยกเลิก' },
      { key: 'refund_method', label: 'คืนเงินเป็น', before: null, after: 'เงินสด' },
    ]);
  });
  it('reads `kind` by its table', () => {
    expect(fieldChanges({ table: 'cash_movements', before: {}, after: { kind: 'pay_out' } })[0]!.after).toBe('นำเงินออก');
    expect(fieldChanges({ table: 'role_assignments', before: {}, after: { kind: 'loan' } })[0]!.after).toBe('ยืมตัว');
  });
});

it('names the bill as printed on the receipt', () => {
  expect(historyPlace({ billId: '0193f2a1-7c3e-7000-8000-00000000ab12', tableLabel: 'T5' })).toBe('บิล AB12 · T5');
  expect(historyPlace({ billId: null, tableLabel: null })).toBeNull();
});

it('starts with money, not prices or roles', () => {
  expect(MONEY_EVENTS).toHaveLength(Object.keys(HISTORY_EVENTS).length - 2);
  expect(MONEY_EVENTS).not.toContain('menu_price');
});
