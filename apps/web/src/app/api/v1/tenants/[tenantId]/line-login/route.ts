import { publicRoute } from "@/lib/api/route";
import { LineLoginBody, TenantParams } from "@/modules/members/schema";
import { loginWithLine } from "@/modules/members/server/line-login";

/**
 * POST /api/v1/tenants/:tenantId/line-login — from the shop's LIFF app: verify the
 * customer's LINE ID token with LINE and record them (name, LINE picture).
 */
export const POST = publicRoute({ params: TenantParams, body: LineLoginBody }, ({ params, body }) =>
  loginWithLine(params.tenantId, body.idToken),
);
