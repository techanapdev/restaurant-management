import { describe, expect, it } from 'vitest';
import { draftFrom, planFor, slugFrom } from './index';

const plans = [{ key: 'chain', branch_quota: 20 }, { key: 'starter', branch_quota: 1 }, { key: 'growth', branch_quota: 3 }];

describe('slugFrom', () => {
  it('uses the Latin letters of a name', () => expect(slugFrom(' Baan Suan Café! ')).toBe('baan-suan-cafe'));
  it('leaves Thai names to a person', () => expect(slugFrom('ครัวบ้านสวน 9')).toBe(''));
  it('fits the database rule', () => expect(slugFrom('a'.repeat(39) + ' b' + 'c'.repeat(9))).toMatch(/^[a-z0-9][a-z0-9-]{2,39}$/));
});

describe('planFor', () => {
  it('keeps what they asked for', () => expect(planFor('starter', 9, plans)).toBe('starter'));
  it('else the smallest plan with room', () => {
    expect(planFor(null, 2, plans)).toBe('growth');
    expect(planFor('gone', null, plans)).toBe('starter');
    expect(planFor(null, 99, plans)).toBe('chain');
  });
});

it('carries over what the customer typed', () => {
  expect(draftFrom({ shopName: 'Nang Nuan', email: null, planKey: null, branchCount: 3 }, plans))
    .toEqual({ name: 'Nang Nuan', slug: 'nang-nuan', planKey: 'growth', ownerEmail: '' });
});
