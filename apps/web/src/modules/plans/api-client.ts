import { api } from "@/lib/api/client";
import type { PlanBody, ShopTermsBody } from "./schema";

/** `told` = shops whose owners were told that their next terms get worse. */
type Saved = { key: string; told: number };
export const createPlan = (body: PlanBody) => api<Saved>("/plans", { method: "POST", body });
export const updatePlan = (key: string, body: PlanBody) => api<Saved>(`/plans/${key}`, { method: "PUT", body });
export const saveShopTerms = (tenantId: string, body: ShopTermsBody) => api<{ id: string }>(`/tenants/${tenantId}/terms`, { method: "PUT", body });
