import { publicRoute } from "@/lib/api/route";
import { checkHealth } from "@/modules/health/server/health-service";

/**
 * GET /api/v1/health — for uptime monitors and load balancers. No sign-in.
 * 200 `{ data: { status: "ok", database: "ok" } }`, or 503 when the database does not answer.
 */
export const GET = publicRoute({}, ({ supabase }) => checkHealth(supabase));
