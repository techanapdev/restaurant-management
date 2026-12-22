import { requestIp, withRateLimit } from "@/lib/api/rate-limit";
import { publicRoute } from "@/lib/api/route";
import { LeadBody } from "@/modules/leads/schema";
import { submitLead } from "@/modules/leads/server/leads-service";

/**
 * POST /api/v1/leads — public: the landing page's contact form. Rate limited per IP;
 * stored through the service role only (nobody can call the database function directly).
 */
export const POST = withRateLimit(
  (request) => [{ bucket: "lead_ip", key: requestIp(request.headers) }],
  publicRoute({ body: LeadBody }, ({ body }) => submitLead(body)),
);
