import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { addonYearly, ADDONS, amountDue, listedFeatures, monthsSaved, PLAN_FEATURES, planFeatures, termChanges } from './plans';

describe('plan features', () => {
  it('match the database', () => {
    const dir = join(__dirname, '../../../../supabase/migrations');
    const sql = readdirSync(dir).sort().map((f) => readFileSync(join(dir, f), 'utf8')).join('\n');
    const last = [...sql.matchAll(/function app\.plan_features\(\) returns[\s\S]*?array\[([^\]]+)\]/g)].at(-1)![1]!;
    expect([...last.matchAll(/'(\w+)'/g)].map((m) => m[1])).toEqual(PLAN_FEATURES.map((f) => f.key));
  });
  it('are included unless switched off', () => {
    expect(planFeatures({ line: false })).toEqual({ online_booking: true, promotions: true, line: false, history: true, stock: true, delivery_apps: true, accounting: true });
    expect(planFeatures(null).history).toBe(true);
  });
  it('list an add-on only where it is included', () => {
    const keys = listedFeatures(planFeatures({ line: false, stock: false, accounting: false })).map((f) => f.key);
    expect(keys).toEqual(['online_booking', 'promotions', 'line', 'history', 'delivery_apps']);
  });
});

it('prices every add-on', () => {
  expect(ADDONS.map((a) => [a.key, a.price])).toEqual([['stock', 390], ['delivery_apps', 99], ['accounting', 190]]);
});

it('sells add-ons by the year for ten months', () => {
  expect(ADDONS.map((a) => [a.key, addonYearly(a.price)])).toEqual([['stock', 3900], ['delivery_apps', 990], ['accounting', 1900]]);
});

describe('termChanges', () => {
  const now = { branches: 3, perBranch: false, minBranches: 1, monthly: 100, yearly: 1000, features: planFeatures({}) };
  it('is empty when nothing changes, or only the other cycle does', () => {
    expect(termChanges(now, { ...now, yearly: 1200 }, 'monthly')).toEqual([]);
  });
  it('lists price, branches and features', () => {
    expect(termChanges(now, { ...now, branches: 2, monthly: 150, yearly: 1000, features: planFeatures({ line: false }) }, 'monthly')).toEqual([
      { kind: 'price', from: 100, to: 150, fromPerBranch: false, toPerBranch: false },
      { kind: 'branches', from: 3, to: 2 },
      { kind: 'feature', label: 'สมาชิกและสรุปปิดยอดใน LINE', on: false },
    ]);
  });
});

it('charges a price per branch for the open branches, and for the minimum', () => {
  const chain = { perBranch: true, minBranches: 5 };
  expect(amountDue(chain, 790, 2)).toBe(3950);
  expect(amountDue(chain, 790, 7)).toBe(5530);
  expect(amountDue({ perBranch: true, minBranches: 1 }, 0.1, 3)).toBe(0.3);
  expect(amountDue({ perBranch: false, minBranches: 1 }, 1490, 3)).toBe(1490);
});

it('counts free months only when whole', () => {
  expect(monthsSaved(590, 5900)).toBe(2);
  expect(monthsSaved(100, 1150)).toBe(0);
  expect(monthsSaved(null, 5900)).toBe(0);
});
