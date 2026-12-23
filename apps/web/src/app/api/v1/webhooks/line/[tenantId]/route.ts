import { after } from "next/server";
import { requestIp, withRateLimit } from "@/lib/api/rate-limit";
import { reportError } from "@/lib/observability/report-error";
import { Id } from "@/lib/schemas";
import { handleBotEvents, isFromLine } from "@/modules/line-reports/server/bot-service";

const answer = (status: number) => new Response(null, { status, headers: { "Cache-Control": "no-store" } });
const tenantOf = (request: Request) => new URL(request.url).pathname.split("/").at(-1) ?? "";

/**
 * POST /api/v1/webhooks/line/:tenantId — events of one shop's LINE OA. Not built with route():
 * the signature covers the raw body. Answers first and works after, as LINE advises.
 */
export const POST = withRateLimit(
  (request) => [{ bucket: "line_webhook", key: `${requestIp(request.headers)}|${tenantOf(request)}` }],
  async (request: Request) => {
    const tenant = Id.safeParse(tenantOf(request));
    if (!tenant.success) return answer(404);
    if (Number(request.headers.get("content-length") ?? 0) > 1024 * 1024) return answer(413);
    const body = await request.text();
    const failed = (error: unknown) =>
      reportError({ error, source: "api", requestId: crypto.randomUUID(), method: "POST", path: "/api/v1/webhooks/line/:tenantId" });
    try {
      if (!(await isFromLine(tenant.data, body, request.headers.get("x-line-signature")))) return answer(401);
    } catch (error) {
      await failed(error);
      return answer(500);
    }
    after(() => handleBotEvents(tenant.data, body).catch(failed));
    return answer(200);
  },
);
