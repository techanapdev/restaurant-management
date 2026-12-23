import { describe, expect, it } from 'vitest';
import { byDue, dueState, partnerTotals, shopFlags, type PartnerShopFacts } from './index';

const today = '2026-12-23';
const shop = (x: Partial<PartnerShopFacts> = {}): PartnerShopFacts => ({
  status: 'active', createdAt: '2026-01-01T00:00:00Z', ownerJoined: true, branches: 1, branchQuota: 3, lastUsedOn: today, billing: null, ...x,
});
const due = (dueOn: string, fee = 1200, cycle: 'monthly' | 'yearly' = 'monthly') => ({ dueOn, fee, cycle });

describe('partner shops', () => {
  it('is late from the day after', () => {
    expect(['2026-12-22', '2026-12-23', '2026-12-30', '2026-12-31'].map((d) => dueState(shop({ billing: due(d) }), today))).toEqual(['late', 'soon', 'soon', 'later']);
    expect(dueState(shop(), today)).toBe('unset');
  });
  it('flags what needs a call', () => {
    expect(shopFlags(shop(), today)).toEqual([]);
    expect(shopFlags(shop({ lastUsedOn: '2026-12-15', branches: 3 }), today)).toEqual(['quiet', 'full']);
    expect(shopFlags(shop({ ownerJoined: false, lastUsedOn: null }), today)).toEqual(['owner']);
    expect(shopFlags(shop({ lastUsedOn: null, createdAt: '2026-12-20T00:00:00Z' }), today)).toEqual([]); // just opened
    expect(shopFlags(shop({ status: 'suspended', lastUsedOn: null }), today)).toEqual([]);
  });
  it('adds up running shops only', () => {
    expect(partnerTotals([
      shop({ billing: due('2026-12-01', 1000) }), shop({ billing: due('2027-01-22', 12000, 'yearly'), branches: 2 }), shop(),
      shop({ status: 'closed', billing: due('2026-12-01', 5000) }),
    ], today)).toEqual({ running: 3, branches: 4, monthly: 2000, unset: 1, late: { shops: 1, amount: 1000 }, next30: { shops: 1, amount: 12000 } });
  });
  it('puts the most urgent first and stopped shops last', () => {
    const a = shop({ status: 'closed', billing: due('2026-01-01') }), b = shop(), c = shop({ billing: due('2027-01-01') }), d = shop({ billing: due('2026-12-01') });
    expect(byDue([a, b, c, d])).toEqual([d, c, b, a]);
  });
});
