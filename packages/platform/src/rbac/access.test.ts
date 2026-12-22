import { describe, expect, it } from 'vitest';
import { can, homeFor, type AccessScope } from './access';

const scope = (p: Partial<AccessScope>): AccessScope => ({
  tenant_id: 't1', tenant_name: 'T', branch_id: null, branch_name: null, role_key: 'owner',
  via_grant_id: null, permissions: [], ...p,
});

describe('can', () => {
  const cashier = [scope({ role_key: 'cashier', branch_id: 'b1', permissions: ['payment.confirm'] })];
  it('branch scope covers only that branch', () => {
    expect(can(cashier, 'payment.confirm', { tenantId: 't1', branchId: 'b1' })).toBe(true);
    expect(can(cashier, 'payment.confirm', { tenantId: 't1', branchId: 'b2' })).toBe(false);
    expect(can(cashier, 'payment.confirm', { tenantId: 't1' })).toBe(false);
  });
  it('brand scope covers every branch', () => {
    const owner = [scope({ permissions: ['payment.confirm'] })];
    expect(can(owner, 'payment.confirm', { tenantId: 't1', branchId: 'b9' })).toBe(true);
    expect(can(owner, 'payment.confirm', { tenantId: 't2', branchId: 'b9' })).toBe(false);
  });
});

describe('homeFor', () => {
  it('routes by highest rank', () => {
    expect(homeFor([], true)).toEqual({ kind: 'platform' });
    expect(homeFor([], false)).toEqual({ kind: 'none' });
    expect(
      homeFor([scope({ role_key: 'cashier', branch_id: 'b1' }), scope({ role_key: 'branch_manager', branch_id: 'b2' })], false),
    ).toEqual({ kind: 'branch', tenantId: 't1', branchId: 'b2' });
    expect(homeFor([scope({ role_key: 'owner' })], false)).toEqual({ kind: 'brand', tenantId: 't1' });
  });
});
