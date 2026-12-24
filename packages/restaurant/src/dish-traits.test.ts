import { describe, expect, it } from 'vitest';
import { dishTraits, eatingHabits, rankDishes, type OrderedRow } from './dish-traits';

const t = (name: string, options: string[] = [], category: string | null = 'อาหาร') => dishTraits({ name, options, category });

describe('dishTraits', () => {
  it.each([
    ['ข้าวกะเพราหมูกรอบ', ['หมูกรอบ'], 'กะเพรา'],
    ['กะเพราหมูสับไข่ดาว', ['หมู', 'ไข่'], 'กะเพรา'],
    ['ต้มยำกุ้งน้ำข้น', ['กุ้ง'], 'ต้มยำ'],
    ['ผัดไทยกุ้งสด', ['กุ้ง'], 'เส้น'],
    ['ก๋วยเตี๋ยวเนื้อตุ๋น', ['เนื้อวัว'], 'เส้น'],
    ['เนื้อปลากะพงทอดน้ำปลา', ['ปลา'], 'ทอด'],
    ['เนื้อปูผัดผงกะหรี่', ['ปู'], 'ผัด'],
    ['ปลาหมึกย่าง', ['หมึก'], 'ย่าง'],
    ['ส้มตำปลาร้า', [], 'ยำ / ตำ'],
    ['ข้าวผัดทะเล', ['ทะเลรวม'], 'ข้าวผัด'],
    ['ผัดผักบุ้งน้ำมันหอย', [], 'ผัด'],
    ['ผัดหมี่ เจ', ['เจ / มังสวิรัติ'], 'ผัด'],
    ['เจ้าสัวพิเศษ', [], null],
    ['ข้าวสวย', [], null],
  ])('%s', (name, meats, style) => expect(t(name)).toMatchObject({ meats, style }));

  it('reads the meat and spice chosen as options, and not what was left out', () => {
    expect(t('ข้าวกะเพรา', ['ไก่', 'เผ็ดน้อย'])).toEqual({ meats: ['ไก่'], style: 'กะเพรา', spice: 'เผ็ดน้อย' });
    expect(t('ข้าวกะเพราไก่', ['ไม่ใส่ไข่', 'ไม่เผ็ด'])).toEqual({ meats: ['ไก่'], style: 'กะเพรา', spice: 'ไม่เผ็ด' });
  });

  it('drinks and sweets have no meat', () => {
    expect(t('ชาไข่มุก', [], 'เครื่องดื่ม')).toMatchObject({ meats: [], style: 'เครื่องดื่ม' });
    expect(t('บัวลอยไข่หวาน', [], 'ของหวาน')).toMatchObject({ meats: [], style: 'ของหวาน' });
  });
});

const row = (name: string, qty: number, over: Partial<OrderedRow> = {}): OrderedRow => ({ name, category: 'อาหาร', options: [], hour: 12, qty, sales: qty * 50, ...over });

describe('eatingHabits', () => {
  const rows = [row('กะเพราไก่', 6), row('กะเพราไก่', 2, { hour: 18, options: ['ไข่ดาว'] }), row('ข้าวสวย', 1), row('ชาเย็น', 1, { category: 'เครื่องดื่ม' })];
  const h = eatingHabits(rows);
  it('shares are of everything ordered', () => {
    expect(h.dishes).toBe(10);
    expect(h.meats).toEqual([{ name: 'ไก่', qty: 8, sales: 400, percent: 80 }, { name: 'ไข่', qty: 2, sales: 100, percent: 20 }]);
  });
  it('says when, and what it could not place', () => {
    expect(h.partsOfDay.map((p) => [p.qty, p.top[0]])).toEqual([[8, 'กะเพราไก่'], [2, 'กะเพราไก่']]);
    expect(h.unknown).toEqual({ qty: 1, names: ['ข้าวสวย'] });
  });
  it('is empty without orders', () => expect(eatingHabits([])).toMatchObject({ dishes: 0, meats: [], partsOfDay: [] }));
});

it('ranks by count or by sales', () => {
  const rows = [row('ถูก', 5, { sales: 50 }), row('แพง', 1, { sales: 500 })];
  expect(rankDishes(rows, 'qty')[0]!.name).toBe('ถูก');
  expect(rankDishes(rows, 'sales')[0]!.name).toBe('แพง');
});
