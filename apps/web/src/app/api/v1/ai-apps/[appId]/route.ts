import { route } from "@/lib/api/route";
import { AppParams } from "@/modules/connections/schema";
import { disconnectApp } from "@/modules/connections/server/oauth-service";

/** DELETE /api/v1/ai-apps/:appId — disconnect an AI app; it stops working at once (owner). */
export const DELETE = route({ params: AppParams }, ({ supabase, params }) => disconnectApp(supabase, params.appId));
