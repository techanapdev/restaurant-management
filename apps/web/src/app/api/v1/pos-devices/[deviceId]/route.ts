import { route } from "@/lib/api/route";
import { DeviceParams } from "@/modules/pos-access/schema";
import { revokeDevice } from "@/modules/pos-access/server/pos-access-service";

/** DELETE /api/v1/pos-devices/:deviceId — the device can no longer sign anyone in. */
export const DELETE = route({ params: DeviceParams }, ({ supabase, params }) => revokeDevice(supabase, params.deviceId));
