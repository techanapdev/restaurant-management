import { route } from "@/lib/api/route";
import { DecideSupportBody, SupportRequestParams } from "@/modules/access/schema";
import { decideSupportRequest } from "@/modules/access/server/support-service";

/** PATCH /api/v1/support-requests/:requestId — the owner allows or declines. */
export const PATCH = route({ params: SupportRequestParams, body: DecideSupportBody }, ({ supabase, params, body }) =>
  decideSupportRequest(supabase, params.requestId, body));
