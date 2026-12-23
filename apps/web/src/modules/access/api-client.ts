import { api } from "@/lib/api/client";
import type {
  AcceptedInvitation, AcceptInvitationBody, AskSupportBody, CreatedShop, CreateShopBody, DecideSupportBody, GrantSupportBody,
  ReissuedInvitation, ShopDraftBody, SupportAccess, SupportOptions,
} from "./schema";

export const acceptInvitation = (token: string, body: AcceptInvitationBody) =>
  api<AcceptedInvitation>(`/invitations/${token}/accept`, { method: "POST", body });

export const fetchSupportAccess = (tenantId: string) => api<SupportAccess[]>(`/tenants/${tenantId}/support-access`);
export const fetchSupportOptions = (tenantId: string) => api<SupportOptions>(`/tenants/${tenantId}/support-access/options`);
export const grantSupportAccess = (tenantId: string, body: GrantSupportBody) =>
  api<{ id: string }>(`/tenants/${tenantId}/support-access`, { method: "POST", body });
export const renewSupportAccess = (grantId: string, days: number) =>
  api<{ id: string }>(`/support-access/${grantId}/renew?days=${days}`, { method: "POST" });
export const revokeSupportAccess = (grantId: string) =>
  api<{ id: string }>(`/support-access/${grantId}`, { method: "DELETE" });

export const askSupportAccess = (tenantId: string, body: AskSupportBody) =>
  api<{ id: string }>(`/tenants/${tenantId}/support-requests`, { method: "POST", body });
export const decideSupportRequest = (requestId: string, body: DecideSupportBody) =>
  api<{ grantId: string | null }>(`/support-requests/${requestId}`, { method: "PATCH", body });

export const reissueOwnerInvitation = (tenantId: string, email?: string) =>
  api<ReissuedInvitation>(`/tenants/${tenantId}/owner-invitation`, { method: "POST", body: { email } });
export const createShop = (body: CreateShopBody) => api<CreatedShop>(`/shops`, { method: "POST", body });
export const saveShopDraft = (requestId: string, body: ShopDraftBody) =>
  api<{ requestId: string }>(`/requests/${requestId}/draft`, { method: "PUT", body });
