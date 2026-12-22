import { api } from "@/lib/api/client";
import type { AcceptedInvitation, AcceptInvitationBody, CreatedShop, CreateShopBody, SupportAccess } from "./schema";

export const acceptInvitation = (token: string, body: AcceptInvitationBody) =>
  api<AcceptedInvitation>(`/invitations/${token}/accept`, { method: "POST", body });

export const fetchSupportAccess = (tenantId: string) => api<SupportAccess[]>(`/tenants/${tenantId}/support-access`);
export const renewSupportAccess = (grantId: string) =>
  api<{ id: string }>(`/support-access/${grantId}/renew`, { method: "POST" });
export const revokeSupportAccess = (grantId: string) =>
  api<{ id: string }>(`/support-access/${grantId}`, { method: "DELETE" });

export const createShop = (body: CreateShopBody) => api<CreatedShop>(`/shops`, { method: "POST", body });
