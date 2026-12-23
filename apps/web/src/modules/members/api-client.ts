import { api } from "@/lib/api/client";
import type { CustomerPage, MemberSearch, AdjustPointsBody, Member, MemberErased, MemberExport, MemberLookupBody } from "./schema";

export const lookupMember = (tenantId: string, body: MemberLookupBody) =>
  api<Member | null>(`/tenants/${tenantId}/members/lookup`, { method: "POST", body });
export const searchMembers = (tenantId: string, body: MemberSearch, signal?: AbortSignal) =>
  api<CustomerPage>(`/tenants/${tenantId}/members/search`, { method: "POST", body, signal });
export const adjustPoints = (customerId: string, body: AdjustPointsBody) =>
  api<{ points: number }>(`/customers/${customerId}/points`, { method: "POST", body });
/** Copy of one member's data (member.manage); logged in the audit log. */
export const exportMember = (customerId: string) =>
  api<MemberExport>(`/customers/${customerId}/export`, { method: "POST" });
/** Erase a member on their request (member.manage): bills stay without them. */
export const eraseMember = (customerId: string) =>
  api<MemberErased>(`/customers/${customerId}`, { method: "DELETE" });
