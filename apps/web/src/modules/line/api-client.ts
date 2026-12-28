import { segmentQuery, type Segment } from "@rm/platform/segment";
import { api } from "@/lib/api/client";
import type { EmailNewsBody, ClaimBody, RedeemBody, JoinBody, ProfileBody, SendStatus, LineMember, LineSettingsBody, LineSetupStatus, MemberUpdate, ScanCode, SendRound } from "./schema";

/* Customer page (LIFF). */
export const fetchMe = (tenantId: string, idToken: string) =>
  api<LineMember | null>(`/tenants/${tenantId}/line/me`, { method: "POST", body: { idToken } });
export const join = (tenantId: string, body: JoinBody) => api<MemberUpdate>(`/tenants/${tenantId}/line/join`, { method: "POST", body });
export const claim = (tenantId: string, body: ClaimBody) => api<MemberUpdate>(`/tenants/${tenantId}/line/claim`, { method: "POST", body });
export const setConsent = (tenantId: string, idToken: string, marketing: boolean) =>
  api<LineMember>(`/tenants/${tenantId}/line/consent`, { method: "PUT", body: { idToken, marketing } });
export const setEmailNews = (tenantId: string, body: EmailNewsBody) =>
  api<MemberUpdate>(`/tenants/${tenantId}/line/email-news`, { method: "PUT", body, timeoutMs: 30_000 });
export const saveProfile = (tenantId: string, body: ProfileBody) =>
  api<MemberUpdate>(`/tenants/${tenantId}/line/profile`, { method: "PUT", body });
const act = (tenantId: string, path: string, body: object) => api<MemberUpdate>(`/tenants/${tenantId}/line/${path}`, { method: "POST", body });
export const redeem = (tenantId: string, body: RedeemBody) => act(tenantId, "rewards", body);
export const saveCode = (tenantId: string, idToken: string, code: string) => act(tenantId, "codes", { idToken, code });
export const newScanCode = (tenantId: string, idToken: string, coupon?: string) =>
  api<ScanCode>(`/tenants/${tenantId}/line/scan-code`, { method: "POST", body: { idToken, coupon } });
export const attachBooking = (tenantId: string, idToken: string, token: string) => act(tenantId, "bookings", { idToken, token });
export const cancelBooking = (tenantId: string, idToken: string, bookingId: string) => act(tenantId, `bookings/${bookingId}/cancel`, { idToken });

/* Owner. */
export const saveSettings = (tenantId: string, body: LineSettingsBody) =>
  api<{ tenantId: string }>(`/tenants/${tenantId}/line-settings`, { method: "PUT", body });
export const saveToken = (tenantId: string, token: string | null) =>
  api<{ tenantId: string }>(`/tenants/${tenantId}/line-settings/token`, { method: "PUT", body: { token } });
/** Ask LINE how the shop's setup stands (takes a few seconds). */
export const checkSetup = (tenantId: string, signal?: AbortSignal) =>
  api<LineSetupStatus>(`/tenants/${tenantId}/line-settings/check`, { signal, timeoutMs: 30_000 });
export const setWebhook = (tenantId: string) =>
  api<{ webhookUrl: string }>(`/tenants/${tenantId}/line-settings/webhook`, { method: "POST", timeoutMs: 30_000 });
export const testWebhook = (tenantId: string) =>
  api<{ ok: boolean; message: string }>(`/tenants/${tenantId}/line-settings/webhook/test`, { method: "POST", timeoutMs: 30_000 });

export const fetchCouponStatus = (promotionId: string, segment: Segment, signal?: AbortSignal) =>
  api<SendStatus>(`/promotions/${promotionId}/line-coupons?${segmentQuery(segment)}`, { signal });
/** Issue coupons to the members of the group who may get one and queue the messages. */
export const queueCoupons = (promotionId: string, segment: Segment) => api<{ queued: number }>(`/promotions/${promotionId}/line-coupons`, { method: "POST", body: segment });
/** Send the next messages; `retryFailed` first puts failed ones back. Call until `more` is false. */
export const sendCoupons = (promotionId: string, retryFailed = false) =>
  api<SendRound>(`/promotions/${promotionId}/line-coupons/send`, { method: "POST", body: { retryFailed }, timeoutMs: 60_000 });
