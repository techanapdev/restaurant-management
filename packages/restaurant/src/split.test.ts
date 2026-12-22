import { describe, expect, it } from 'vitest';
import { checkAllocation, splitEvenly } from './split';

describe('splitEvenly', () => {
  it('parts add up exactly', () => {
    const parts = splitEvenly(10000, 3);
    expect(parts).toEqual([3334, 3333, 3333]);
    expect(parts.reduce((a, b) => a + b)).toBe(10000);
  });
});

describe('checkAllocation', () => {
  const items = [
    { id: 'a', qty: 1 },
    { id: 'b', qty: 2 },
  ];
  it('allows sharing one dish across bills in fractions', () => {
    const r = checkAllocation(items, [
      { orderItemId: 'a', billId: 'x', qty: 1 / 3 },
      { orderItemId: 'a', billId: 'y', qty: 1 / 3 },
      { orderItemId: 'a', billId: 'z', qty: 1 / 3 },
      { orderItemId: 'b', billId: 'x', qty: 2 },
    ]);
    expect(r).toEqual({ overAllocated: [], unallocated: [] });
  });
  it('flags over-allocation and leftovers', () => {
    const r = checkAllocation(items, [
      { orderItemId: 'a', billId: 'x', qty: 1 },
      { orderItemId: 'a', billId: 'y', qty: 1 },
      { orderItemId: 'b', billId: 'x', qty: 1 },
    ]);
    expect(r.overAllocated).toEqual(['a']);
    expect(r.unallocated).toEqual([{ id: 'b', remaining: 1 }]);
  });
});
