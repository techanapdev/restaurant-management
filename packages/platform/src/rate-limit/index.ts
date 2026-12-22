/**
 * Request rate limits for sign-in and device/customer endpoints. The counting is
 * done in Postgres (public.rate_limit_hit) so every server instance shares it;
 * these are the limits and the pure helpers around them.
 */
export const RATE_LIMITS = {
  /** Email sign-in, per client IP. */
  login_ip: { limit: 10, windowSeconds: 60 },
  /** Email sign-in, per email address (slows guessing one account from many IPs). */
  login_email: { limit: 5, windowSeconds: 60 },
  /** PIN sign-in on a branch device, per client IP. */
  pos_login_ip: { limit: 20, windowSeconds: 60 },
  /** Customer QR menu and ordering, per client IP. */
  qr_ip: { limit: 60, windowSeconds: 60 },
  /** Print bridge polling, per bridge token. */
  print_bridge: { limit: 120, windowSeconds: 60 },
} as const satisfies Record<string, { limit: number; windowSeconds: number }>;

export type RateBucket = keyof typeof RATE_LIMITS;

export interface RateCheck {
  bucket: RateBucket;
  key: string;
}

/**
 * The caller's IP from proxy headers: the first entry of x-forwarded-for (the
 * client, as set by the hosting edge), else x-real-ip, else "unknown" (all such
 * requests then share one counter, which fails safe).
 */
export function clientIp(header: (name: string) => string | null | undefined): string {
  const first = header('x-forwarded-for')?.split(',')[0]?.trim();
  const ip = first || header('x-real-ip')?.trim();
  return ip ? ip.slice(0, 64).toLowerCase() : 'unknown';
}

/** Same counter for "A@Shop.test " and "a@shop.test". */
export const emailKey = (email: string) => email.trim().toLowerCase().slice(0, 254);

/** The token in an `Authorization: Bearer <token>` header, or null. */
export function bearerToken(authorization: string | null | undefined): string | null {
  const m = /^Bearer\s+(\S{1,512})$/i.exec(authorization?.trim() ?? '');
  return m ? m[1]! : null;
}

/** The longest wait among the checks (0 = go ahead). */
export const longestWait = (waits: readonly number[]) => Math.max(0, ...waits.map((w) => (Number.isFinite(w) ? w : 0)));

/** Thai message for a refused request. */
export function tooManyMessage(retryAfterSeconds: number): string {
  const s = Math.max(1, Math.ceil(retryAfterSeconds));
  return s < 60 ? `ลองบ่อยเกินไป กรุณารอ ${s} วินาทีแล้วลองใหม่` : `ลองบ่อยเกินไป กรุณารอ ${Math.ceil(s / 60)} นาทีแล้วลองใหม่`;
}
