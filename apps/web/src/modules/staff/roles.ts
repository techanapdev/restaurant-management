// Plain values shared by client and server, kept apart from schema.ts so client bundles do not pull in zod.
import { ROLES, type RoleKey } from "@rm/platform/rbac";

export type GrantableRoleKey = Exclude<RoleKey, "owner">;

/** Roles that can be given from the staff page: everything but owner (the database also checks rank). */
export const GRANTABLE_ROLE_KEYS = (Object.keys(ROLES) as RoleKey[]).filter(
  (k): k is GrantableRoleKey => k !== "owner",
) as [GrantableRoleKey, ...GrantableRoleKey[]];
