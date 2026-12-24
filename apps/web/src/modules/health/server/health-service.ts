import "server-only";
import { ApiError } from "@/lib/api/errors";
import { createAnonClient } from "@/lib/supabase/anon";

/** One round trip to the database; throws 503 when it does not answer. */
export async function checkHealth(): Promise<{ status: "ok"; database: "ok" }> {
  const { data, error } = await createAnonClient().rpc("health_check");
  if (error || data !== true) throw new ApiError(503, "unavailable", "ฐานข้อมูลไม่ตอบสนอง");
  return { status: "ok", database: "ok" };
}
