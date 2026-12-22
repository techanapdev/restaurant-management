import "server-only";
import { ApiError } from "@/lib/api/errors";
import type { createClient } from "@/lib/supabase/server";

type Supabase = Awaited<ReturnType<typeof createClient>>;

/** One round trip to the database; throws 503 when it does not answer. */
export async function checkHealth(supabase: Supabase): Promise<{ status: "ok"; database: "ok" }> {
  const { data, error } = await supabase.rpc("health_check");
  if (error || data !== true) throw new ApiError(503, "unavailable", "ฐานข้อมูลไม่ตอบสนอง");
  return { status: "ok", database: "ok" };
}
