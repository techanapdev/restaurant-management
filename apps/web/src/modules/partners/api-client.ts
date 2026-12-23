import { api } from "@/lib/api/client";
import type { CreatePartnerBody, PartnerInvitation, UpdatePartnerBody } from "./schema";

export const createPartner = (body: CreatePartnerBody) => api<{ id: string }>("/partners", { method: "POST", body });
export const updatePartner = (partnerId: string, body: UpdatePartnerBody) =>
  api<{ id: string }>(`/partners/${partnerId}`, { method: "PATCH", body });

export const addMember = (partnerId: string, email: string) =>
  api<{ userId: string }>(`/partners/${partnerId}/members`, { method: "POST", body: { email } });
export const removeMember = (partnerId: string, userId: string) =>
  api<{ userId: string }>(`/partners/${partnerId}/members/${userId}`, { method: "DELETE" });

export const inviteMember = (partnerId: string, email: string) =>
  api<PartnerInvitation>(`/partners/${partnerId}/invitations`, { method: "POST", body: { email } });
export const revokeInvitation = (partnerId: string, invitationId: string) =>
  api<{ id: string }>(`/partners/${partnerId}/invitations/${invitationId}`, { method: "DELETE" });

export const acceptPartnerInvitation = (token: string) =>
  api<{ partnerId: string }>(`/partner-invitations/${token}/accept`, { method: "POST" });
