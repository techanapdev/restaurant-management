import { route } from "@/lib/api/route";
import { RequestParams } from "@/modules/requests/schema";
import { takeRequest } from "@/modules/requests/server/requests-service";

/** POST /api/v1/requests/:requestId/take — I'll handle this one. */
export const POST = route({ params: RequestParams }, ({ supabase, params }) => takeRequest(supabase, params.requestId));
