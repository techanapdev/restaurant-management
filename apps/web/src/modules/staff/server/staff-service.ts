import "server-only";
import type { Database } from "@rm/db";
import type { SupabaseClient } from "@supabase/supabase-js";
import { unwrap } from "@/lib/api/route";
import type { ChangeRoleBody, CreatedInvitation, InviteStaffBody, StaffOverview } from "../schema";

type Db = SupabaseClient<Database>;

// Every function acts as the signed-in user; the database checks staff.manage,
// branch scope and rank, and keeps the shop's owner.

/** Staff, open invitations and the roles the caller may give, for one shop. */
export async function getStaffOverview(db: Db, tenantId: string): Promise<StaffOverview> {
  return unwrap(await db.rpc("staff_overview", { p_tenant: tenantId })) as unknown as StaffOverview;
}

/** Creates the invitation; the caller sends the link themselves (no email service yet). */
export async function inviteStaff(db: Db, tenantId: string, body: InviteStaffBody): Promise<CreatedInvitation> {
  return unwrap(
    await db.rpc("invite_staff", {
      p_tenant: tenantId,
      p_email: body.email,
      p_role_key: body.roleKey,
      p_branch: body.branchId ?? undefined,
    }),
  ) as unknown as CreatedInvitation;
}

export async function revokeInvitation(db: Db, invitationId: string) {
  unwrap(await db.rpc("revoke_staff_invitation", { p_invitation: invitationId }));
  return { id: invitationId };
}

/** Ends the old role and starts the new one; returns the new assignment id. */
export async function changeStaffRole(db: Db, assignmentId: string, body: ChangeRoleBody) {
  const id = unwrap(
    await db.rpc("change_staff_role", {
      p_assignment: assignmentId,
      p_role_key: body.roleKey,
      p_branch: body.branchId ?? undefined,
    }),
  );
  return { id };
}

export async function removeStaffRole(db: Db, assignmentId: string) {
  unwrap(await db.rpc("remove_staff_role", { p_assignment: assignmentId }));
  return { id: assignmentId };
}
