import { connection } from "@/lib/connection";
import type { ApiErrorBody } from "./errors";

/** The server answered with an error envelope. */
export class ApiRequestError extends Error {
  constructor(readonly status: number, readonly body: ApiErrorBody) {
    super(body.message);
    this.name = "ApiRequestError";
  }
}

/** No answer at all (offline, DNS, timeout). Status is unknown. */
export class NetworkError extends Error {
  constructor(cause: unknown) {
    super("เชื่อมต่อเซิร์ฟเวอร์ไม่ได้", { cause });
    this.name = "NetworkError";
  }
}

/** HTTP status of a failed call, or null when the request never got an answer. */
export const failureStatus = (err: unknown): number | null => (err instanceof ApiRequestError ? err.status : null);

export interface ApiOptions {
  method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  body?: unknown;
  timeoutMs?: number;
  signal?: AbortSignal;
}

/** Typed same-origin call to `/api/v1/*` returning the `data` of the envelope. */
export async function api<T>(path: string, { method = "GET", body, timeoutMs = 15_000, signal }: ApiOptions = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api/v1${path}`, {
      method,
      credentials: "same-origin",
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]) : AbortSignal.timeout(timeoutMs),
    });
  } catch (err) {
    if (signal?.aborted) throw err;
    connection.noAnswer();
    throw new NetworkError(err);
  }
  connection.answered();
  const payload = (await res.json().catch(() => null)) as { data?: T; error?: ApiErrorBody } | null;
  if (!res.ok || !payload || payload.error) {
    throw new ApiRequestError(res.status, payload?.error ?? { code: "internal_error", message: `HTTP ${res.status}` });
  }
  return payload.data as T;
}
