import { route } from "@/lib/api/route";
import { AssignmentParams, ChangeRoleBody } from "@/modules/staff/schema";
import { changeStaffRole, removeStaffRole } from "@/modules/staff/server/staff-service";

/** PATCH /api/v1/tenants/:tenantId/staff/assignments/:assignmentId — give this person another role or branch. */
export const PATCH = route({ params: AssignmentParams, body: ChangeRoleBody }, ({ supabase, params, body }) =>
  changeStaffRole(supabase, params.assignmentId, body),
);

/** DELETE /api/v1/tenants/:tenantId/staff/assignments/:assignmentId — end this role now. */
export const DELETE = route({ params: AssignmentParams }, ({ supabase, params }) => removeStaffRole(supabase, params.assignmentId));
