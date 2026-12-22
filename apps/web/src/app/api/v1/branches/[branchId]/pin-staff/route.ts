import { route } from "@/lib/api/route";
import { AddPinStaffBody, BranchParams } from "@/modules/pos-access/schema";
import { addPinStaff } from "@/modules/pos-access/server/pos-access-service";

/** POST /api/v1/branches/:branchId/pin-staff — add staff who sign in with a PIN (no email). */
export const POST = route({ params: BranchParams, body: AddPinStaffBody }, ({ supabase, params, body }) =>
  addPinStaff(supabase, params.branchId, body),
);
