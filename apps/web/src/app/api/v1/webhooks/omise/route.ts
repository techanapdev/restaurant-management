import { isOmiseWebhook } from "@rm/platform/billing";
import { requestIp, withRateLimit } from "@/lib/api/rate-limit";
import { reportError } from "@/lib/observability/report-error";
import { settleFromWebhook } from "@/modules/subscription/server/subscription-service";

const answer = (status: number) => new Response(null, { status, headers: { "Cache-Control": "no-store" } });

/**
 * POST /api/v1/webhooks/omise — Omise says a charge changed. Not built with route(): the signature
 * covers the raw body. The body is only a hint; the charge is read back from Omise before anything changes.
 */
export const POST = withRateLimit(
  (request) => [{ bucket: "omise_webhook_ip", key: requestIp(request.headers) }],
  async (request: Request) => {
    if (Number(request.headers.get("content-length") ?? 0) > 256 * 1024) return answer(413);
    const body = await request.text();
    const signed = await isOmiseWebhook({
      secret: process.env.OMISE_WEBHOOK_SECRET ?? "", body, nowSeconds: Math.floor(Date.now() / 1000),
      signature: request.headers.get("omise-signature"), timestamp: request.headers.get("omise-signature-timestamp"),
    });
    if (!signed) return answer(401);
    try {
      const event = JSON.parse(body) as { key?: string; data?: { id?: string } };
      const id = event.data?.id;
      if (event.key?.startsWith("charge.") && typeof id === "string" && /^chrg_[a-z0-9_]{5,60}$/.test(id)) await settleFromWebhook(id);
      return answer(200);
    } catch (error) {
      await reportError({ error, source: "api", requestId: crypto.randomUUID(), method: "POST", path: "/api/v1/webhooks/omise" });
      return answer(500);
    }
  },
);
