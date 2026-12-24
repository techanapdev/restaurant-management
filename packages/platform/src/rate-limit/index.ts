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
  /**
   * Customer QR menu and ordering, per client IP and table. Phones at one table share
   * the shop's Wi-Fi IP; each polls about 6 times a minute, so a full table stays well
   * under this while a script hammering one table is cut off.
   */
  qr_table: { limit: 90, windowSeconds: 60 },
  /**
   * Backstop per client IP across all tables (OWASP: limit per client without punishing
   * users behind one shared address): roughly 100 phones on one restaurant network.
   */
  qr_ip: { limit: 600, windowSeconds: 60 },
  /** The customer screen calling pickup numbers, per client IP: each asks 15 times a minute, a shop has a few. */
  pickup_screen_ip: { limit: 240, windowSeconds: 60 },
  /** Customer sign-in with LINE from a shop's LIFF page, per client IP (public, calls LINE). */
  line_login_ip: { limit: 20, windowSeconds: 60 },
  /** What members do on that page (rewards, codes, bookings), per client IP: several phones share a shop's Wi-Fi. */
  line_member_ip: { limit: 60, windowSeconds: 60 },
  /** Entering a promotion code from a table's QR page, per table (the database also stops a table after 10 wrong codes). */
  qr_promo_table: { limit: 10, windowSeconds: 60 },
  /** Landing-page contact form, per client IP: a person sends a few, a bot many. */
  lead_ip: { limit: 5, windowSeconds: 3600 },
  /** Self sign-up (new account and trial shop), per client IP. */
  signup_ip: { limit: 5, windowSeconds: 3600 },
  /** Public table booking: making or cancelling a booking, per client IP. */
  booking_ip: { limit: 10, windowSeconds: 3600 },
  /** Public table booking: the same phone, so one number can't fill a shop from many IPs. */
  booking_phone: { limit: 5, windowSeconds: 86400 },
  /** Public booking page: looking up free times and a booking link, per client IP. */
  booking_read_ip: { limit: 120, windowSeconds: 60 },
  /** Ordering ahead from a shop's link: placing or cancelling, per client IP (an office may share one). */
  preorder_ip: { limit: 20, windowSeconds: 3600 },
  /** Ordering ahead: the same phone, so one number can't flood a shop from many IPs. */
  preorder_phone: { limit: 10, windowSeconds: 86400 },
  /** Ordering ahead: the menu and the customer's status page, per client IP. */
  preorder_read_ip: { limit: 120, windowSeconds: 60 },
  /** Rating a meal from a receipt's link: opening it, and answering, per client IP (a shop's Wi-Fi is shared). */
  feedback_read_ip: { limit: 120, windowSeconds: 60 },
  feedback_ip: { limit: 30, windowSeconds: 3600 },
  /** Other systems reading a shop's data: per API key, and per IP so keys can't be guessed at speed. */
  open_api_key: { limit: 120, windowSeconds: 60 },
  open_api_ip: { limit: 600, windowSeconds: 60 },
  /** AI apps asking for every shop from the same few addresses, so well above one shop's limit. */
  mcp_ip: { limit: 3000, windowSeconds: 60 },
  /** AI apps trading codes and tokens. Per IP; everyone's Claude or ChatGPT comes from a few of them, so it is high. */
  oauth_token_ip: { limit: 600, windowSeconds: 60 },
  /** Opening the consent page, per person: it reads the app's document from the internet. */
  oauth_consent_user: { limit: 30, windowSeconds: 60 },
  /** Payment provider webhooks, per sender IP: far above real traffic. */
  omise_webhook_ip: { limit: 300, windowSeconds: 60 },
  /** A shop's LINE bot webhook, per sender IP and shop: busy groups included. */
  line_webhook: { limit: 600, windowSeconds: 60 },
  /** Confirmation links for news by email: per member, and per address, so nobody fills a stranger's mailbox. */
  email_confirm_member: { limit: 10, windowSeconds: 86400 },
  email_confirm_address: { limit: 4, windowSeconds: 86400 },
  /** Pressing the button behind a link in an email, per client IP. */
  email_link_ip: { limit: 30, windowSeconds: 60 },
  /** One-click unsubscribe, per sender IP: mail companies post many people's from one address. */
  email_unsubscribe_ip: { limit: 1200, windowSeconds: 60 },
  /** Bounce and complaint webhooks from the email provider, per sender IP. */
  resend_webhook_ip: { limit: 1200, windowSeconds: 60 },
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

/** The QR table token in /api/v1/qr/<token>/..., or null. */
export function qrTokenFromPath(pathname: string): string | null {
  const m = /^\/api\/v1\/qr\/([^/?#]{1,200})(?:\/|$)/.exec(pathname);
  return m ? decodeURIComponent(m[1]!) : null;
}

/** Rate checks for entering a promotion code: as any QR request, plus per table whatever the IP. */
export const qrPromoChecks = (ip: string, pathname: string): RateCheck[] => [
  ...qrChecks(ip, pathname),
  { bucket: 'qr_promo_table', key: qrTokenFromPath(pathname) ?? 'none' },
];

/** Rate checks for a customer QR request: per IP and table, plus a per-IP backstop. */
export function qrChecks(ip: string, pathname: string): RateCheck[] {
  const token = qrTokenFromPath(pathname) ?? 'none';
  return [
    { bucket: 'qr_table', key: `${ip}|${token}` },
    { bucket: 'qr_ip', key: ip },
  ];
}
