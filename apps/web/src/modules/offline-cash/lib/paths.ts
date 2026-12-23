type Branch = { tenantId: string; branchId: string };

export const offlineCashPath = (b: Branch, sessionId?: string) =>
  `/t/${b.tenantId}/b/${b.branchId}/offline-cash${sessionId ? `?session=${sessionId}` : ""}`;

/**
 * Open the offline page with a full page load: without a connection the service
 * worker answers it from this device, which it can't do for an in-app navigation.
 */
export const openOfflineCash = (b: Branch, sessionId?: string) => window.location.assign(offlineCashPath(b, sessionId));

/** The same for the POS: its stored copy opens without a connection. */
// eslint-disable-next-line @next/next/no-location-assign-relative-destination -- a full load on purpose
export const openPos = (b: Branch) => window.location.assign(`/t/${b.tenantId}/b/${b.branchId}/pos`);
