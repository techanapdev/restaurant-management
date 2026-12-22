import { route } from "@/lib/api/route";
import { BridgeParams } from "@/modules/printing/schema";
import { revokeBridge } from "@/modules/printing/server/printing-service";

/** DELETE /api/v1/print-bridges/:bridgeId — the bridge stops getting jobs at once. */
export const DELETE = route({ params: BridgeParams }, ({ supabase, params }) => revokeBridge(supabase, params.bridgeId));
