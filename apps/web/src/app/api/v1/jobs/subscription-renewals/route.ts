import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse, connection } from "next/server";
import { bearerToken } from "@rm/platform/rate-limit";
import { omiseReady } from "@/lib/omise/api";
import { renewSubscriptions } from "@/modules/subscription/server/subscription-service";

const digest = (s: string) => createHash("sha256").update(s).digest();

/** GET /api/v1/jobs/subscription-renewals — run daily by the scheduler with "Authorization: Bearer $CRON_SECRET". Returns counts only. */
export async function GET(request: Request) {
  await connection();
  const secret = process.env.CRON_SECRET;
  const given = bearerToken(request.headers.get("authorization"));
  if (!secret || secret.length < 16 || !given || !timingSafeEqual(digest(given), digest(secret))) {
    return NextResponse.json({ error: { code: "unauthenticated" } }, { status: 401 });
  }
  if (!omiseReady()) return NextResponse.json({ data: { skipped: "payments are off" } });
  return NextResponse.json({ data: await renewSubscriptions() }, { headers: { "Cache-Control": "no-store" } });
}
