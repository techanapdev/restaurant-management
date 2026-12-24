/** Delivery apps whose orders staff key in. Names mirror app.delivery_app_name (a test checks). */
export const DELIVERY_APPS = [
  { key: 'lineman', name: 'LINE MAN' },
  { key: 'grab', name: 'GrabFood' },
  { key: 'shopee', name: 'ShopeeFood' },
  { key: 'robinhood', name: 'Robinhood' },
  { key: 'other', name: 'แอปอื่น' },
] as const;
export type DeliveryApp = (typeof DELIVERY_APPS)[number]['key'];
export const DELIVERY_REF_MAX = 40;

/** Commission in percent, for each app a branch takes. */
export type DeliveryRates = Partial<Record<DeliveryApp, number>>;

export const deliveryAppName = (app: DeliveryApp): string => DELIVERY_APPS.find((a) => a.key === app)!.name;

/** "GrabFood GF-123": what the kitchen ticket and the bill are called. */
export const deliveryLabel = (d: { app: DeliveryApp; ref: string }): string => `${deliveryAppName(d.app)} ${d.ref.trim()}`.trim();

/** branches.settings.deliveryApps, ignoring anything that is not an app with a rate. */
export function deliveryRates(settings: unknown): DeliveryRates {
  const saved = settings && typeof settings === 'object' ? (settings as Record<string, unknown>).deliveryApps : null;
  if (!saved || typeof saved !== 'object') return {};
  return Object.fromEntries(
    DELIVERY_APPS.flatMap(({ key }) => {
      const rate = (saved as Record<string, unknown>)[key];
      return typeof rate === 'number' && rate >= 0 && rate <= 100 ? [[key, rate]] : [];
    }),
  );
}
