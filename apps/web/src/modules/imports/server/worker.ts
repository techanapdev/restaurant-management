import "server-only";
import { ApiError } from "@/lib/api/errors";

/** The import worker (tools/migrator, `migrate serve`). It holds the database login; we only know its address. */
export const importsReady = () => !!process.env.MIGRATOR_URL && (process.env.MIGRATOR_TOKEN?.length ?? 0) >= 32;

/** Statuses the worker answers on purpose, with a message for the person. */
const SAID = { 403: "forbidden", 422: "rule_violation", 503: "unavailable", 504: "unavailable" } as const;

/** The worker could not be reached: it has not started the step. */
export class WorkerUnreachable extends Error {}

/** Have the worker redeem a ticket. Resolves with what the step found. */
export async function runStep(ticket: string, files: Record<string, string>): Promise<unknown> {
  if (!importsReady()) throw new ApiError(503, "unavailable", "ยังไม่เปิดใช้การนำเข้าผ่านหน้าเว็บ");
  let res: Response;
  try {
    res = await fetch(new URL("/v1/steps", process.env.MIGRATOR_URL), {
      method: "POST",
      headers: { authorization: `Bearer ${process.env.MIGRATOR_TOKEN}`, "content-type": "application/json" },
      body: JSON.stringify({ ticket, files }),
      signal: AbortSignal.timeout(290_000),
      cache: "no-store",
      redirect: "error",
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === "TimeoutError") {
      throw new ApiError(504, "unavailable", "ใช้เวลานานเกินไป รอสักครู่แล้วโหลดหน้าใหม่");
    }
    throw new WorkerUnreachable();
  }
  const body = (await res.json().catch(() => null)) as { message?: string; data?: unknown } | null;
  if (res.ok && body) return body.data;
  if (res.status === 401 || res.status === 503) {
    if (res.status === 401) console.error(JSON.stringify({ level: "error", event: "import_worker_refused_token" }));
    throw new WorkerUnreachable(res.status === 503 ? body?.message : undefined);
  }
  const code = SAID[res.status as keyof typeof SAID];
  throw new ApiError(code ? res.status : 502, code ?? "unavailable", body?.message || "ทำขั้นตอนนี้ไม่สำเร็จ ลองใหม่อีกครั้ง");
}
