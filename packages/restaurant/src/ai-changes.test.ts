import { describe, expect, it } from 'vitest';
import { aiChangeLines, aiChangeTitle } from './ai-changes';

describe('AI changes in words', () => {
  it('shows only the prices that change', () => {
    const rows = [{ name: 'กะเพรา', before: { price: 60, takeaway_price: null, delivery_price: 70 }, after: { price: 65, takeaway_price: null, delivery_price: 75.5 } }];
    expect(aiChangeTitle('prices', rows)).toBe('เปลี่ยนราคา 1 เมนู');
    expect(aiChangeLines('prices', rows).map((l) => [l.label, l.before, l.after])).toEqual([['หน้าร้าน', '฿60.00', '฿65.00'], ['เดลิเวอรี', '฿70.00', '฿75.50']]);
  });
  it('a channel without its own price follows the shop', () =>
    expect(aiChangeLines('prices', [{ name: 'x', before: { price: 1, takeaway_price: null, delivery_price: null }, after: { price: 1, takeaway_price: 5, delivery_price: null } }]))
      .toEqual([{ name: 'x', label: 'กลับบ้าน', before: 'ตามราคาหน้าร้าน', after: '฿5.00' }]));
  it('counts a dish once over several branches', () => {
    const rows = ['สยาม', 'อารีย์'].map((branch) => ({ name: 'กุ้ง', branch, before: { state: 'available' }, after: { state: 'today' } }));
    expect(aiChangeTitle('sold_out', rows)).toBe('ตั้งของหมด 1 เมนู');
    expect(aiChangeLines('sold_out', rows)[1]).toEqual({ name: 'กุ้ง', label: 'อารีย์', before: 'มีขาย', after: 'หมดวันนี้' });
  });
  it('says which way dishes go', () => {
    expect(aiChangeTitle('on_menu', [{ name: 'a', after: { active: false } }])).toBe('เอาออกจากเมนู 1 เมนู');
    expect(aiChangeTitle('on_menu', [{ name: 'a', after: { active: false } }, { name: 'b', after: { active: true } }])).toBe('เปิดและปิดเมนู 2 เมนู');
  });
  it('spells out a promotion and what it does not limit', () => {
    const line = aiChangeLines('promotion', [{ name: 'บ่าย', after: { kind: 'percent', value: 10, max_discount: 50, min_subtotal: 200, code: 'BAI10', ends_at: '2026-12-31T16:59:00Z' } }])[0]!.after;
    expect(line).toContain('ลด 10% · ไม่เกิน ฿50.00 · เมื่อสั่งครบ ฿200.00 · โค้ด BAI10 · ถึง 31 ธ.ค. 2569');
    expect(line).toContain('ไม่จำกัดจำนวนครั้ง');
  });
  it('sums up a whole setup and spells out its parts', () => {
    const rows = [
      { type: 'station' as const, name: 'ครัวร้อน', branch: 'หลัก', after: { key: 'hot' } },
      { type: 'dish' as const, name: 'กะเพรา', after: { category: 'ข้าว', price: 60 } },
      { type: 'options' as const, name: 'ไข่', after: { options: [{ name: 'ไข่ดาว', price: 10 }, { name: 'ไม่ใส่', price: 0 }], dishes: ['กะเพรา'] } },
      { type: 'room' as const, name: 'ในร้าน', branch: 'หลัก', after: { tables: [{ seats: 4 }, { seats: 2 }] } },
    ];
    expect(aiChangeTitle('setup', rows)).toBe('ตั้งร้าน 1 เมนู · 1 จุดครัว · 1 กลุ่มตัวเลือก · 2 โต๊ะ');
    expect(aiChangeLines('setup', rows).map((l) => l.after)).toEqual(['หลัก', '฿60.00', 'ไข่ดาว +฿10.00, ไม่ใส่', '2 โต๊ะ 6 ที่นั่ง']);
  });
});
