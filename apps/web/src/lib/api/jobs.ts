import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";
import { bearerToken } from "@rm/platform/rate-limit";
import { NextResponse, connection } from "next/server";

const digest = (s: string) => createHash("sha256").update(s).digest();

/** A job the scheduler calls with "Authorization: Bearer $CRON_SECRET". It answers with counts only. */
export const job = (run: () => Promise<Record<string, unknown>>) => async (request: Request) => {
  await connection();
  const secret = process.env.CRON_SECRET;
  const given = bearerToken(request.headers.get("authorization"));
  if (!secret || secret.length < 16 || !given || !timingSafeEqual(digest(given), digest(secret))) {
    return NextResponse.json({ error: { code: "unauthenticated" } }, { status: 401 });
  }
  return NextResponse.json({ data: await run() }, { headers: { "Cache-Control": "no-store" } });
};
