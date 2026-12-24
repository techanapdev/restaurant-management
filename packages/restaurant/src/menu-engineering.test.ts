import { describe, expect, it } from 'vitest';
import { menuEngineering } from './menu-engineering';

const d = (name: string, qty: number, price: number) => ({ name, qty, sales: qty * price });

describe('menuEngineering', () => {
  const now = [d('กะเพรา', 100, 60), d('ข้าวผัด', 100, 50), d('ปลากะพง', 10, 350), d('สลัด', 10, 60), d('น้ำเปล่า', 40, 15)];
  const costs = new Map([['กะเพรา', 20], ['ข้าวผัด', 30], ['ปลากะพง', 150], ['สลัด', 40]]);
  const out = menuEngineering(now, [d('กะเพรา', 80, 60), d('ข้าวผัด', 200, 50), d('สลัด', 4, 60)], costs);
  const of = (name: string) => out.find((x) => x.name === name)!;

  it('puts each dish in its quarter', () =>
    expect(['กะเพรา', 'ข้าวผัด', 'ปลากะพง', 'สลัด'].map((n) => of(n).class)).toEqual(['star', 'plowhorse', 'puzzle', 'dog']));
  it('works out margin and food cost', () => expect(of('ข้าวผัด')).toMatchObject({ margin: 20, foodCostPercent: 60 }));
  it('does not judge a dish without a priced recipe', () => expect(of('น้ำเปล่า')).toMatchObject({ class: null, margin: null, foodCostPercent: null }));
  it('shows a trend only from enough sales before', () => expect(['กะเพรา', 'ข้าวผัด', 'สลัด', 'ปลากะพง'].map((n) => of(n).change)).toEqual([25, -50, null, null]));
  it('survives nothing sold, one dish and free dishes', () => {
    expect(menuEngineering([], [], new Map())).toEqual([]);
    expect(menuEngineering([d('a', 1, 10)], [], new Map([['a', 5]]))[0]!.class).toBeNull();
    expect(menuEngineering([d('a', 1, 0)], [], new Map([['a', 5]]))[0]!.foodCostPercent).toBeNull();
  });
});
