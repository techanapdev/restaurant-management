import { route } from "@/lib/api/route";
import { RequestParams, RequestStatusBody } from "@/modules/requests/schema";
import { setRequestStatus } from "@/modules/requests/server/requests-service";

/** PATCH /api/v1/requests/:requestId — move a request along (platform admins; partners for their shops). */
export const PATCH = route({ params: RequestParams, body: RequestStatusBody }, ({ supabase, params, body }) =>
  setRequestStatus(supabase, params.requestId, body.status),
);
