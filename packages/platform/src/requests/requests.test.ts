import { describe, expect, it } from 'vitest';
import { fillDraft, planFor, slugFrom } from './index';

const plan = (key: string, min_branches: number, branch_quota: number, published = true) => ({ key, min_branches, branch_quota, published });
const plans = [plan('chain', 5, 500), plan('starter', 1, 20), plan('pro', 1, 20), plan('deal', 1, 2, false)];

describe('slugFrom', () => {
  it('uses the Latin letters of a name', () => expect(slugFrom(' Baan Suan Café! ')).toBe('baan-suan-cafe'));
  it('leaves Thai names to a person', () => expect(slugFrom('ครัวบ้านสวน 9')).toBe(''));
  it('fits the database rule', () => expect(slugFrom('a'.repeat(39) + ' b' + 'c'.repeat(9))).toMatch(/^[a-z0-9][a-z0-9-]{2,39}$/));
});

describe('planFor', () => {
  it('keeps what they asked for', () => expect(planFor('starter', 9, plans)).toBe('starter'));
  it('else one made for that many branches', () => {
    expect(planFor(null, 2, plans)).toBe('starter');
    expect(planFor('gone', null, plans)).toBe('starter');
    expect(planFor(null, 5, plans)).toBe('chain');
    expect(planFor(null, 999, plans)).toBe('chain');
  });
  it('else the smallest with room', () => expect(planFor(null, 2, [plan('big', 1, 20), plan('small', 1, 3), plan('one', 1, 1)])).toBe('small'));
});

describe('fillDraft', () => {
  const draft = { name: 'Nang Nuan', slug: null, planKey: null, branchCount: 3, ownerEmail: null };
  it('suggests the link name and plan from what the customer typed', () =>
    expect(fillDraft(draft, plans)).toEqual({ ...draft, slug: 'nang-nuan', planKey: 'starter' }));
  it('keeps what the team has saved', () =>
    expect(fillDraft({ ...draft, slug: 'nn-bkk', planKey: 'chain' }, plans)).toMatchObject({ slug: 'nn-bkk', planKey: 'chain' }));
});
