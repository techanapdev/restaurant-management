import { route } from "@/lib/api/route";
import { StaffParams } from "@/modules/pos-access/schema";
import { removePinStaff } from "@/modules/pos-access/server/pos-access-service";

/** DELETE /api/v1/pin-staff/:userId — end their role; the PIN stops working. */
export const DELETE = route({ params: StaffParams }, ({ supabase, params }) => removePinStaff(supabase, params.userId));
