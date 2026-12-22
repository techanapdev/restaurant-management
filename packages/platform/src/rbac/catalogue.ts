// Mirror of supabase/migrations/*_rbac_catalogue.sql. catalogue.test.ts keeps them in sync.

export const PERMISSIONS = [
  'tenant.read', 'tenant.update', 'branch.read', 'branch.manage', 'branch.settings',
  'staff.read', 'staff.manage', 'staff.transfer.request', 'staff.transfer.approve', 'staff.loan',
  'support.grant', 'audit.read', 'menu.read', 'menu.write', 'menu.override',
  'table.read', 'table.manage', 'order.read', 'order.write', 'order.void',
  'bill.read', 'bill.settle', 'payment.confirm', 'kitchen.read', 'kitchen.update',
  'stock.read', 'stock.write', 'supplier.manage', 'booking.manage', 'shift.manage',
  'report.read', 'dayclose.perform', 'promo.manage', 'member.read', 'member.manage',
  'settings.manage',
] as const;
export type Permission = (typeof PERMISSIONS)[number];

export const ROLES = {
  owner:          { name: 'เจ้าของ',        scope: 'tenant', rank: 100, singleBranch: false },
  brand_manager:  { name: 'ผู้จัดการแบรนด์', scope: 'tenant', rank: 80,  singleBranch: false },
  area_manager:   { name: 'ผู้จัดการเขต',    scope: 'branch', rank: 60,  singleBranch: false },
  branch_manager: { name: 'ผู้จัดการสาขา',   scope: 'branch', rank: 40,  singleBranch: true },
  cashier:        { name: 'แคชเชียร์',       scope: 'branch', rank: 10,  singleBranch: true },
  waiter:         { name: 'พนักงานเสิร์ฟ',   scope: 'branch', rank: 10,  singleBranch: true },
  kitchen:        { name: 'ครัว',           scope: 'branch', rank: 10,  singleBranch: true },
} as const satisfies Record<string, { name: string; scope: 'tenant' | 'branch'; rank: number; singleBranch: boolean }>;
export type RoleKey = keyof typeof ROLES;

/** Roles the given rank may assign (strictly lower rank). */
export const assignableRoles = (myRank: number): RoleKey[] =>
  (Object.keys(ROLES) as RoleKey[]).filter((k) => ROLES[k].rank < myRank);
