import { api } from "@/lib/api/client";
import type { ChangeRoleBody, CreatedInvitation, InviteStaffBody, StaffOverview } from "./schema";

const base = (tenantId: string) => `/tenants/${tenantId}/staff`;

export const fetchStaffOverview = (tenantId: string, signal?: AbortSignal) =>
  api<StaffOverview>(base(tenantId), { signal });

export const inviteStaff = (tenantId: string, body: InviteStaffBody) =>
  api<CreatedInvitation>(`${base(tenantId)}/invitations`, { method: "POST", body });

export const revokeInvitation = (tenantId: string, invitationId: string) =>
  api<{ id: string }>(`${base(tenantId)}/invitations/${invitationId}`, { method: "DELETE" });

export const changeStaffRole = (tenantId: string, assignmentId: string, body: ChangeRoleBody) =>
  api<{ id: string }>(`${base(tenantId)}/assignments/${assignmentId}`, { method: "PATCH", body });

export const removeStaffRole = (tenantId: string, assignmentId: string) =>
  api<{ id: string }>(`${base(tenantId)}/assignments/${assignmentId}`, { method: "DELETE" });
