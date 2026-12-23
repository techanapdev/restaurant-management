import { api } from "@/lib/api/client";
import type { AddCodeBody, MemberCoupon, PromotionBody, PromotionReport, ReferralBody } from "./schema";

type Ref = { id: string };

export const createPromotion = (tenantId: string, body: PromotionBody) =>
  api<Ref>(`/tenants/${tenantId}/promotions`, { method: "POST", body });
export const updatePromotion = (promotionId: string, body: PromotionBody) =>
  api<Ref>(`/promotions/${promotionId}`, { method: "PUT", body });
export const addCode = (promotionId: string, body: AddCodeBody) =>
  api<Ref>(`/promotions/${promotionId}/codes`, { method: "POST", body });
export const issueCoupons = (promotionId: string, count: number) =>
  api<{ codes: string[] }>(`/promotions/${promotionId}/coupons`, { method: "POST", body: { count } });
export const saveReferral = (tenantId: string, body: ReferralBody) =>
  api<{ tenantId: string }>(`/tenants/${tenantId}/referral-program`, { method: "PUT", body });
export const fetchReport = (tenantId: string, from: string, to: string, signal?: AbortSignal) =>
  api<PromotionReport>(`/tenants/${tenantId}/promotions/report?from=${from}&to=${to}`, { signal });

export const fetchMemberCoupons = (customerId: string, signal?: AbortSignal) =>
  api<MemberCoupon[]>(`/customers/${customerId}/coupons`, { signal });
export const fetchReferralCode = (customerId: string) =>
  api<{ code: string }>(`/customers/${customerId}/referral-code`, { method: "POST" });
