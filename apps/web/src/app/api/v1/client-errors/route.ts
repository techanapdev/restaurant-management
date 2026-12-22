import { publicRoute } from "@/lib/api/route";
import { ClientErrorBody } from "@/modules/observability/schema";
import { recordClientError } from "@/modules/observability/server/client-error-service";

/**
 * POST /api/v1/client-errors — an error boundary reports a crash in the browser.
 * No sign-in (the login, invitation and QR pages have boundaries too); same-origin only,
 * small bodies, rate-limited, scrubbed before it reaches logs or the error tracker.
 */
export const POST = publicRoute({ body: ClientErrorBody, maxBodyBytes: 8 * 1024 }, ({ body, requestId }) =>
  recordClientError(body, requestId),
);
