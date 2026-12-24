import { route } from "@/lib/api/route";
import { KeyParams } from "@/modules/connections/schema";
import { revokeKey } from "@/modules/connections/server/connection-service";

/** DELETE /api/v1/api-keys/:keyId — revoke a key; it stops working at once (owner). */
export const DELETE = route({ params: KeyParams }, ({ supabase, params }) => revokeKey(supabase, params.keyId));
