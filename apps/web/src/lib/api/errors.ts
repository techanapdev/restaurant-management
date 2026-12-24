/** Error codes shared by server and client. */
export type ApiErrorCode =
  | "bad_request"
  | "unauthenticated"
  | "forbidden"
  | "not_found"
  | "conflict"
  | "rule_violation"
  | "payload_too_large"
  | "unsupported_media_type"
  | "rate_limited"
  | "internal_error"
  | "unavailable";

export interface ApiErrorBody {
  code: ApiErrorCode;
  message: string;
  requestId?: string;
  issues?: Array<{ path: string; message: string }>;
}

/** Throw from a service to send a specific status/message to the client. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: ApiErrorCode,
    message: string,
    readonly issues?: ApiErrorBody["issues"],
  ) {
    super(message);
    this.name = "ApiError";
  }

  static notFound(what = "ไม่พบข้อมูล") {
    return new ApiError(404, "not_found", what);
  }
  static forbidden(message = "ไม่มีสิทธิ์ทำรายการนี้") {
    return new ApiError(403, "forbidden", message);
  }
}

interface PostgresLikeError {
  code?: string;
  message?: string;
}

/**
 * Map a Postgres/PostgREST error to an API error. Messages we raise on purpose
 * (P0001 business rules) are safe to show; everything else gets a generic text.
 */
export function fromDatabaseError(err: PostgresLikeError): ApiError {
  switch (err.code) {
    case "42501":
      return ApiError.forbidden();
    case "P0001":
      return new ApiError(422, "rule_violation", err.message ?? "ทำรายการไม่ได้");
    case "22023":
    case "22P02":
    case "23502":
      return new ApiError(400, "bad_request", "ข้อมูลไม่ถูกต้อง");
    case "23505":
      return new ApiError(409, "conflict", "ข้อมูลนี้มีอยู่แล้ว");
    case "23503":
    case "23514":
      return new ApiError(422, "rule_violation", "ข้อมูลอ้างอิงไม่ถูกต้อง");
    case "PGRST116":
      return ApiError.notFound();
    case "PT409": // raised on purpose: someone else changed it first
      return new ApiError(409, "conflict", err.message ?? "ข้อมูลถูกแก้ไปแล้ว");
    case "PT401": // an API key that is wrong or revoked
      return new ApiError(401, "unauthenticated", err.message ?? "คีย์ใช้ไม่ได้");
    case "PT403": // refused on purpose, with a user-facing reason
      return ApiError.forbidden(err.message);
    case "PT429": // too many tries, counted in the database
      return new ApiError(429, "rate_limited", err.message ?? "ลองบ่อยเกินไป");
    case "PT404": // raised on purpose with a user-facing message (PostgREST answers 404)
      return ApiError.notFound(err.message);
    default:
      return new ApiError(500, "internal_error", "ระบบขัดข้อง กรุณาลองใหม่");
  }
}
