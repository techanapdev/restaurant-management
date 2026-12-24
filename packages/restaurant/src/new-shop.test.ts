import { describe, expect, it } from 'vitest';
import { overlappingTables, type PlanTable } from './floor-plan';
import { matchPhotos } from './photo-match';
import { findShopIdea, SHOP_IDEAS } from './shop-ideas';
import { layOutTables, type LaidOut } from './table-layout';

describe('layOutTables', () => {
  const laid = (r: ReturnType<typeof layOutTables>) => { if (!('tables' in r)) throw new Error('did not fit'); return r as LaidOut; };
  it('places every table inside the room without touching', () => {
    const r = laid(layOutTables([{ count: 6, seats: 4 }, { count: 4, seats: 2, shape: 'round' }, { count: 1, seats: 10 }], { kitchen: true, cashier: true }));
    expect(r.tables).toHaveLength(11);
    expect(overlappingTables(r.tables.map((t): PlanTable => ({ ...t, id: t.label }))).size).toBe(0);
    for (const t of r.tables) {
      expect(t.x - t.w / 2).toBeGreaterThanOrEqual(80);
      expect(t.x + t.w / 2).toBeLessThanOrEqual(r.width - 80);
      expect(t.y - t.h / 2).toBeGreaterThanOrEqual(200);
      expect(t.y + t.h / 2).toBeLessThanOrEqual(r.height - 80);
    }
    expect(r.elements.map((e) => e.kind)).toEqual(['kitchen', 'cashier']);
  });
  it('goes on from the labels there are', () => expect(laid(layOutTables([{ count: 2, seats: 2 }], { labels: ['T1', 'T7', 'บาร์'] })).tables.map((t) => t.label)).toEqual(['T8', 'T9']));
  it('says how many fit a room that is too small', () => expect(layOutTables([{ count: 10, seats: 4 }], { width: 400, height: 400 })).toEqual({ fits: 1, of: 10 }));
  it('a table wider than the room does not fit', () => expect(layOutTables([{ count: 1, seats: 20 }], { width: 300 })).toEqual({ fits: 0, of: 1 }));
});

describe('matchPhotos', () => {
  const dishes = [{ id: 'a', name: 'ข้าวผัด' }, { id: 'b', name: 'ข้าวผัดกุ้ง' }, { id: 'c', name: 'กะเพรา หมูกรอบ' }, { id: 'd', name: 'ชาเย็น' }];
  it('finds dishes by file name', () =>
    expect(matchPhotos(['ข้าวผัด.jpg', 'menu01_ข้าวผัดกุ้ง.PNG', 'กะเพราหมูกรอบ (2).webp', 'IMG_2231.jpg'], dishes)).toEqual(['a', 'b', 'c', null]));
  it('uses a dish once', () => expect(matchPhotos(['ชาเย็น.jpg', 'ชาเย็น (1).jpg'], dishes)).toEqual(['d', null]));
  it('leaves an unclear name open', () => expect(matchPhotos(['ข้าว.jpg'], dishes)).toEqual([null]));
});

describe('shop ideas', () => {
  it('understands what the owner says', () => {
    expect(findShopIdea('อยากเปิดร้านกระเพรา')?.key).toBe('kaprao');
    expect(findShopIdea('ร้าน ก๋วยเตี๋ยว เรือ')?.key).toBe('noodle');
    expect(findShopIdea('ร้านซูชิ')).toBeNull();
  });
  it.each(SHOP_IDEAS.map((i) => [i.key, i] as const))('%s holds together', (_, idea) => {
    expect(new Set(idea.dishes.map((d) => d.name)).size).toBe(idea.dishes.length);
    const stations = idea.stations.map((s) => s.key);
    const categories = idea.dishes.map((d) => d.category);
    expect(idea.dishes.every((d) => stations.includes(d.station_key) && d.price > 0)).toBe(true);
    expect(idea.options.every((o) => o.max <= o.options.length && o.min <= o.max && o.categories.every((c) => categories.includes(c)))).toBe(true);
  });
});
