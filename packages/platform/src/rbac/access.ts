import { ROLES, type Permission, type RoleKey } from './catalogue';

/** One row of the `my_access()` RPC. */
export interface AccessScope {
  tenant_id: string;
  tenant_name: string;
  branch_id: string | null;
  branch_name: string | null;
  role_key: string;
  via_grant_id: string | null;
  permissions: string[];
}

export interface Where {
  tenantId: string;
  /** Omit for brand-level actions. */
  branchId?: string | null;
}

/** UI-only check mirroring app.can_at(): brand-wide scopes cover every branch. */
export function can(access: readonly AccessScope[], perm: Permission, where: Where): boolean {
  return access.some(
    (s) =>
      s.tenant_id === where.tenantId &&
      s.permissions.includes(perm) &&
      (s.branch_id === null || (where.branchId != null && s.branch_id === where.branchId)),
  );
}

export function rankAt(access: readonly AccessScope[], where: Where): number {
  return Math.max(
    0,
    ...access
      .filter((s) => s.tenant_id === where.tenantId && (s.branch_id === null || s.branch_id === where.branchId))
      .map((s) => ROLES[s.role_key as RoleKey]?.rank ?? 0),
  );
}

export type Home =
  | { kind: 'platform' }
  | { kind: 'brand'; tenantId: string }
  | { kind: 'branch'; tenantId: string; branchId: string }
  | { kind: 'none' };

/**
 * Where to land after sign-in. Platform admins go to the platform dashboard;
 * otherwise the highest-ranked scope wins: brand-wide roles to the owner
 * dashboard, branch roles to that branch's dashboard.
 */
export function homeFor(access: readonly AccessScope[], isPlatformAdmin: boolean): Home {
  if (isPlatformAdmin) return { kind: 'platform' };
  const best = [...access].sort(
    (a, b) => (ROLES[b.role_key as RoleKey]?.rank ?? 0) - (ROLES[a.role_key as RoleKey]?.rank ?? 0),
  )[0];
  if (!best) return { kind: 'none' };
  return best.branch_id === null
    ? { kind: 'brand', tenantId: best.tenant_id }
    : { kind: 'branch', tenantId: best.tenant_id, branchId: best.branch_id };
}

/** Group scopes by tenant for the tenant/branch switcher. */
export function tenantsOf(access: readonly AccessScope[]) {
  const map = new Map<string, { id: string; name: string; brandWide: boolean; branches: { id: string; name: string }[] }>();
  for (const s of access) {
    const t = map.get(s.tenant_id) ?? { id: s.tenant_id, name: s.tenant_name, brandWide: false, branches: [] };
    if (s.branch_id === null) t.brandWide = true;
    else if (!t.branches.some((b) => b.id === s.branch_id)) t.branches.push({ id: s.branch_id, name: s.branch_name ?? '' });
    map.set(s.tenant_id, t);
  }
  return [...map.values()];
}
