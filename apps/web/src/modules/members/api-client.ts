import { api } from "@/lib/api/client";
import type { AdjustPointsBody, Member, MemberLookupBody } from "./schema";

export const lookupMember = (tenantId: string, body: MemberLookupBody) =>
  api<Member | null>(`/tenants/${tenantId}/members/lookup`, { method: "POST", body });
export const adjustPoints = (customerId: string, body: AdjustPointsBody) =>
  api<{ points: number }>(`/customers/${customerId}/points`, { method: "POST", body });
