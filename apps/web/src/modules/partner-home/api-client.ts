import { api } from "@/lib/api/client";
import type { BillingBody } from "./schema";

export const setBilling = (tenantId: string, body: BillingBody) => api<{ tenantId: string }>(`/tenants/${tenantId}/partner-billing`, { method: "PUT", body });
export const markReceived = (tenantId: string, dueOn: string) => api<{ dueOn: string }>(`/tenants/${tenantId}/partner-billing/received`, { method: "POST", body: { dueOn } });
