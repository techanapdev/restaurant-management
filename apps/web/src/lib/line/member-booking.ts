/*
 * Booking from the member page: the booking page is another document, so the new
 * booking's token waits in this tab's storage (never in a link) until the member
 * page is open again and adds it to the member's bookings.
 */
const KEY = "member-booking";
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export const bookingPath = (branchId: string, tenantId: string) => `/book/${branchId}?member=${tenantId}`;

/** After booking: back to the member page of the shop they came from. */
export function returnToMember(tenantId: string, bookingToken: string) {
  sessionStorage.setItem(KEY, bookingToken);
  // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- needs a full load: the member page has its own content security policy
  window.location.assign(`/liff/${tenantId}`);
}
export function pendingBooking(): string | null {
  const token = sessionStorage.getItem(KEY);
  return token && UUID.test(token) ? token : null;
}
export const clearPendingBooking = () => sessionStorage.removeItem(KEY);
