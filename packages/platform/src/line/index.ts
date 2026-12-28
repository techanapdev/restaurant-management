// LINE OA per tenant (each shop connects its own OA; tokens stored per tenant).
// Customers reach us through LIFF: ordering, queue, points, notifications.

export * from './messages';
export * from './rich-menu';
export * from './setup';

export type LineMessageKind = 'reply' | 'push';

/**
 * Push quota is the shop's cost, so spend it last:
 * 1. live status inside LIFF (free),
 * 2. reply messages when the customer writes first (free),
 * 3. push only for events the shop switched on.
 */
export type NotifyTier = 'liff_live' | 'reply' | 'push';

export type PushEvent = 'order_ready' | 'queue_called' | 'booking_reminder' | 'points_earned' | 'promotion';

export interface LinePushSettings {
  enabled: Partial<Record<PushEvent, boolean>>;
  monthlyQuota: number;
}

export function chooseTier(
  event: PushEvent,
  ctx: { liffOpen: boolean; replyTokenValid: boolean },
  settings: LinePushSettings,
  usedThisMonth: number,
): NotifyTier | null {
  if (ctx.liffOpen) return 'liff_live';
  if (ctx.replyTokenValid) return 'reply';
  if (settings.enabled[event] && usedThisMonth < settings.monthlyQuota) return 'push';
  return null;
}

// ---------------------------------------------------------------------------
// LINE Login: who the customer is. The LIFF app sends its ID token; the server
// asks LINE to verify it (POST https://api.line.me/oauth2/v2.1/verify) and only
// then trusts the profile. These helpers check LINE's answer.
// ---------------------------------------------------------------------------

export const LINE_VERIFY_PATH = '/oauth2/v2.1/verify';

export interface LineProfile {
  userId: string;
  name: string | null;
  /** Only LINE's own CDN, never an arbitrary URL. */
  pictureUrl: string | null;
}

const LINE_USER_ID = /^U[0-9a-f]{32}$/;
const LINE_PICTURE = /^https:\/\/([a-z0-9-]+\.)*line-scdn\.net\/[^\s"<>]+$/;

/** Is this a LINE profile picture link (same rule as the database)? */
export const isLinePictureUrl = (url: string) => url.length <= 500 && LINE_PICTURE.test(url);

/**
 * Turn LINE's verify response into a profile, re-checking what matters even
 * though LINE already did: the token is for this shop's channel, from LINE, and
 * not expired.
 */
export function profileFromVerifiedToken(
  claims: unknown,
  expect: { channelId: string; nowSeconds: number },
): LineProfile | null {
  if (!claims || typeof claims !== 'object') return null;
  const c = claims as Record<string, unknown>;
  if (c.iss !== 'https://access.line.me' || c.aud !== expect.channelId) return null;
  if (typeof c.exp !== 'number' || c.exp <= expect.nowSeconds) return null;
  if (typeof c.sub !== 'string' || !LINE_USER_ID.test(c.sub)) return null;
  const name = typeof c.name === 'string' ? c.name.slice(0, 100) : null;
  const pictureUrl = typeof c.picture === 'string' && isLinePictureUrl(c.picture) ? c.picture : null;
  return { userId: c.sub, name, pictureUrl };
}
export * from './reports';
