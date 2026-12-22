// LINE OA per tenant (each shop connects its own OA; tokens stored per tenant).
// Customers reach us through LIFF: ordering, queue, points, notifications.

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
