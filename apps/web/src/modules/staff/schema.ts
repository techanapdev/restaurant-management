// Staff who sign in with email: invitations and role changes. The database
// (public.invite_staff, change_staff_role, ...) decides who may do what; these
// schemas only check the shape of requests.
import { z } from "zod";
import { Id } from "@/lib/schemas";
import { GRANTABLE_ROLE_KEYS, type GrantableRoleKey } from "./roles";
export { GRANTABLE_ROLE_KEYS, type GrantableRoleKey };

export const TenantParams = z.object({ tenantId: Id });
export const InvitationParams = z.object({ tenantId: Id, invitationId: Id });
export const AssignmentParams = z.object({ tenantId: Id, assignmentId: Id });

const RoleKey = z.enum(GRANTABLE_ROLE_KEYS);

export const InviteStaffBody = z.object({
  email: z.email("อีเมลไม่ถูกต้อง").max(200),
  roleKey: RoleKey,
  /** Required for branch roles; leave out for brand-wide roles. */
  branchId: Id.nullish(),
});
export type InviteStaffBody = z.infer<typeof InviteStaffBody>;

export const ChangeRoleBody = z.object({
  roleKey: RoleKey,
  branchId: Id.nullish(),
});
export type ChangeRoleBody = z.infer<typeof ChangeRoleBody>;

export interface StaffMember {
  assignmentId: string;
  userId: string;
  name: string;
  /** Null for PIN staff (no real email). */
  email: string | null;
  pinLogin: boolean;
  roleKey: string;
  roleName: string;
  roleRank: number;
  branchId: string | null;
  branchName: string | null;
  /** Borrowed from another branch for one shift. */
  loan: boolean;
  since: string;
  endsAt: string | null;
  isMe: boolean;
  /** The caller may change or remove this role (the database checks again). */
  canManage: boolean;
}

export interface StaffInvitation {
  id: string;
  email: string;
  roleKey: string;
  roleName: string;
  branchId: string | null;
  branchName: string | null;
  token: string;
  createdAt: string;
  expiresAt: string;
  expired: boolean;
  invitedByName: string | null;
}

export interface RoleInfo {
  key: string;
  name: string;
  scope: "tenant" | "branch";
  rank: number;
}

export interface StaffOverview {
  /** The caller manages staff across the whole shop. */
  brandWide: boolean;
  staff: StaffMember[];
  invitations: StaffInvitation[];
  /** Brand-wide roles the caller can give. */
  brandRoleKeys: string[];
  /** Branches the caller manages, with the branch roles they can give there. */
  branches: Array<{ id: string; name: string; roleKeys: string[] }>;
  roles: RoleInfo[];
}

export interface CreatedInvitation {
  id: string;
  token: string;
  expiresAt: string;
}
