"use client";
import { Field, Select } from "@/components/ui";
import type { GrantableRoleKey, StaffOverview } from "../schema";

export interface RoleChoice {
  roleKey: GrantableRoleKey | "";
  branchId: string;
}

/** Roles the caller can give somewhere in the shop, highest first. */
export function grantableRoles(overview: StaffOverview) {
  const keys = new Set([...overview.brandRoleKeys, ...overview.branches.flatMap((b) => b.roleKeys)]);
  return overview.roles.filter((r) => keys.has(r.key));
}

/** Branches where the caller can give this role (none for brand-wide roles). */
export function branchesFor(overview: StaffOverview, roleKey: string) {
  return overview.branches.filter((b) => b.roleKeys.includes(roleKey));
}

export const isBrandRole = (overview: StaffOverview, roleKey: string) =>
  overview.roles.find((r) => r.key === roleKey)?.scope === "tenant";

/** Role, then branch (only for branch roles, limited to branches the caller manages). */
export function RoleBranchFields({ overview, value, onChange }: {
  overview: StaffOverview;
  value: RoleChoice;
  onChange: (next: RoleChoice) => void;
}) {
  const roles = grantableRoles(overview);
  const branches = value.roleKey ? branchesFor(overview, value.roleKey) : [];
  const brandRole = value.roleKey !== "" && isBrandRole(overview, value.roleKey);

  return (
    <>
      <Field label="ตำแหน่ง">
        <Select
          required
          value={value.roleKey}
          onChange={(e) => {
            const roleKey = e.target.value as GrantableRoleKey;
            const allowed = branchesFor(overview, roleKey);
            const branchId = allowed.some((b) => b.id === value.branchId) ? value.branchId : (allowed[0]?.id ?? "");
            onChange({ roleKey, branchId });
          }}
        >
          <option value="" disabled>เลือกตำแหน่ง</option>
          {roles.map((r) => (
            <option key={r.key} value={r.key}>
              {r.name}{r.scope === "tenant" ? " (ดูแลทั้งร้าน)" : ""}
            </option>
          ))}
        </Select>
      </Field>
      {value.roleKey !== "" && !brandRole && (
        <Field label="สาขา">
          <Select required value={value.branchId} onChange={(e) => onChange({ ...value, branchId: e.target.value })}
            options={branches.map((b) => ({ value: b.id, label: b.name }))} />
        </Field>
      )}
    </>
  );
}
