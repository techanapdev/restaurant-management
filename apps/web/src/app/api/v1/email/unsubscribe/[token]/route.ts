import { requestIp, withRateLimit } from "@/lib/api/rate-limit";
import { reportError } from "@/lib/observability/report-error";
import { stopUrl } from "@/lib/email/links";
import { TokenParams } from "@/modules/email-news/schema";
import { unsubscribe } from "@/modules/email-news/server/email-news-service";

type Segment = { params: Promise<{ token: string }> };
const headers = { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" };

/**
 * POST /api/v1/email/unsubscribe/:token — one-click unsubscribe (RFC 8058), called by the mail program, not by
 * our pages: a form body, no cookies, any origin. So not built with route(). An unknown token gets the same answer.
 */
export const POST = withRateLimit<Segment>(
  (request) => [{ bucket: "email_unsubscribe_ip", key: requestIp(request.headers) }],
  async (_request, { params }) => {
    const parsed = TokenParams.safeParse(await params);
    try {
      if (parsed.success) await unsubscribe(parsed.data.token);
      return new Response(null, { status: 200, headers });
    } catch (error) {
      await reportError({ error, source: "api", requestId: crypto.randomUUID(), method: "POST", path: "/api/v1/email/unsubscribe/[token]" });
      return new Response(null, { status: 500, headers });
    }
  },
);

/** GET — a mail program that opens the address instead: show the page with the button. Changes nothing. */
export async function GET(_request: Request, { params }: Segment) {
  const parsed = TokenParams.safeParse(await params);
  return new Response(null, { status: 303, headers: { ...headers, Location: stopUrl(parsed.success ? parsed.data.token : "unknown") } });
}
