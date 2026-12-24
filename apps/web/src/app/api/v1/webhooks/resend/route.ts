import { isResendWebhook } from "@rm/platform/email";
import { requestIp, withRateLimit } from "@/lib/api/rate-limit";
import { reportError } from "@/lib/observability/report-error";
import { handleEmailEvent } from "@/modules/email-news/server/email-news-service";

const answer = (status: number) => new Response(null, { status, headers: { "Cache-Control": "no-store" } });

/**
 * POST /api/v1/webhooks/resend — an email bounced or was reported as spam. Not built with route(): the
 * signature covers the raw body. Handling an event twice changes nothing; an error makes Resend send it again.
 */
export const POST = withRateLimit(
  (request) => [{ bucket: "resend_webhook_ip", key: requestIp(request.headers) }],
  async (request: Request) => {
    if (Number(request.headers.get("content-length") ?? 0) > 256 * 1024) return answer(413);
    const body = await request.text();
    const signed = await isResendWebhook({
      secret: process.env.RESEND_WEBHOOK_SECRET ?? "", body, nowSeconds: Math.floor(Date.now() / 1000),
      id: request.headers.get("svix-id"), timestamp: request.headers.get("svix-timestamp"), signature: request.headers.get("svix-signature"),
    });
    if (!signed) return answer(401);
    try {
      await handleEmailEvent(JSON.parse(body));
      return answer(200);
    } catch (error) {
      await reportError({ error, source: "api", requestId: crypto.randomUUID(), method: "POST", path: "/api/v1/webhooks/resend" });
      return answer(500);
    }
  },
);
