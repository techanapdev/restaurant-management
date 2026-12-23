import { api } from "@/lib/api/client";
import type { TaxInfo, TaxInfoBody } from "./schema";

export const getTaxInfo = (tenantId: string) => api<TaxInfo>(`/tenants/${tenantId}/tax-info`);
export const saveTaxInfo = (tenantId: string, body: TaxInfoBody) =>
  api<TaxInfo>(`/tenants/${tenantId}/tax-info`, { method: "PUT", body });
