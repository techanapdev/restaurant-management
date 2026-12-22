import { describe, expect, it } from 'vitest';
import { routeTickets, type KitchenStation } from './kitchen';

const stations: KitchenStation[] = [
  { key: 'hot', name: 'ครัวร้อน', output: 'both' },
  { key: 'bar', name: 'บาร์น้ำ', output: 'printer' },
  { key: 'dessert', name: 'ของหวาน', output: 'screen' },
];

describe('routeTickets', () => {
  it('splits by station and output', () => {
    const r = routeTickets(
      [
        { id: '1', name: 'ผัดไทย', qty: 1, stationKey: 'hot' },
        { id: '2', name: 'ชาเย็น', qty: 2, stationKey: 'bar' },
        { id: '3', name: 'บิงซู', qty: 1, stationKey: 'dessert' },
        { id: '4', name: 'เมนูใหม่', qty: 1, stationKey: 'unknown' },
      ],
      stations,
    );
    expect(r.screen.map((t) => [t.station.key, t.items.map((i) => i.id)])).toEqual([
      ['hot', ['1', '4']],
      ['dessert', ['3']],
    ]);
    expect(r.print.map((t) => t.station.key)).toEqual(['hot', 'bar']);
  });
});
