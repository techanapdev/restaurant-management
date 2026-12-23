import { describe, expect, it } from 'vitest';
import { can, homeFor, workScreen, type AccessScope } from './access';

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

describe('workScreen', () => {
  const at = { tenantId: 't1', branchId: 'b1' };
  const screen = (...permissions: string[]) => workScreen([scope({ branch_id: 'b1', permissions })], at);
  it('sends each role to its own screen', () => {
    expect(screen('order.write', 'bill.settle', 'table.read', 'kitchen.read')).toBe('pos');
    expect(screen('order.write', 'table.read', 'kitchen.read')).toBe('floor');
    expect(screen('kitchen.read')).toBe('kitchen');
    expect(workScreen([scope({ branch_id: 'b2', permissions: ['kitchen.read'] })], at)).toBeNull();
  });
});

describe('homeFor', () => {
  it('routes by highest rank', () => {
    expect(homeFor([], { isPlatformAdmin: true, isSetupTeam: true })).toEqual({ kind: 'platform' });
    expect(homeFor([], { isPlatformAdmin: false, isSetupTeam: false })).toEqual({ kind: 'none' });
    expect(
      homeFor([scope({ role_key: 'cashier', branch_id: 'b1' }), scope({ role_key: 'branch_manager', branch_id: 'b2' })], { isPlatformAdmin: false, isSetupTeam: false }),
    ).toEqual({ kind: 'branch', tenantId: 't1', branchId: 'b2' });
    expect(homeFor([scope({ role_key: 'owner' })], { isPlatformAdmin: false, isSetupTeam: false })).toEqual({ kind: 'brand', tenantId: 't1' });
  });
  it("sends the setup team to its shop list, not a shop it only borrows", () => {
    // The setup team's borrowed access doesn't make a shop its home.
    const viaGrant = scope({ role_key: 'brand_manager', via_grant_id: 'g1' });
    expect(homeFor([viaGrant], { isPlatformAdmin: false, isSetupTeam: true })).toEqual({ kind: 'setup' });
    expect(homeFor([], { isPlatformAdmin: false, isSetupTeam: true })).toEqual({ kind: 'setup' });
    expect(homeFor([viaGrant, scope({ role_key: 'cashier', branch_id: 'b9' })], { isPlatformAdmin: false, isSetupTeam: true }))
      .toEqual({ kind: 'branch', tenantId: 't1', branchId: 'b9' });
  });
});
