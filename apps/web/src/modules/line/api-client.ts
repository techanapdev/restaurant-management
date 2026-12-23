import { api } from "@/lib/api/client";
import type { ClaimBody, JoinBody, LineCouponStatus, LineMember, LineSettingsBody, MemberUpdate, SendRound } from "./schema";

/* Customer page (LIFF). */
export const fetchMe = (tenantId: string, idToken: string) =>
  api<LineMember | null>(`/tenants/${tenantId}/line/me`, { method: "POST", body: { idToken } });
export const join = (tenantId: string, body: JoinBody) => api<MemberUpdate>(`/tenants/${tenantId}/line/join`, { method: "POST", body });
export const claim = (tenantId: string, body: ClaimBody) => api<MemberUpdate>(`/tenants/${tenantId}/line/claim`, { method: "POST", body });
export const setConsent = (tenantId: string, idToken: string, marketing: boolean) =>
  api<LineMember>(`/tenants/${tenantId}/line/consent`, { method: "PUT", body: { idToken, marketing } });

/* Owner. */
export const saveSettings = (tenantId: string, body: LineSettingsBody) =>
  api<{ tenantId: string }>(`/tenants/${tenantId}/line-settings`, { method: "PUT", body });
export const saveToken = (tenantId: string, token: string | null) =>
  api<{ tenantId: string }>(`/tenants/${tenantId}/line-settings/token`, { method: "PUT", body: { token } });
export const saveLogo = (tenantId: string, path: string | null) =>
  api<{ tenantId: string }>(`/tenants/${tenantId}/logo`, { method: "PUT", body: { path } });

export const fetchCouponStatus = (promotionId: string, signal?: AbortSignal) =>
  api<LineCouponStatus>(`/promotions/${promotionId}/line-coupons`, { signal });
/** Issue coupons to the members who may get one and queue the messages. */
export const queueCoupons = (promotionId: string) => api<{ queued: number }>(`/promotions/${promotionId}/line-coupons`, { method: "POST" });
/** Send the next messages; `retryFailed` first puts failed ones back. Call until `more` is false. */
export const sendCoupons = (promotionId: string, retryFailed = false) =>
  api<SendRound>(`/promotions/${promotionId}/line-coupons/send`, { method: "POST", body: { retryFailed }, timeoutMs: 60_000 });
