import { api } from "@/lib/api/client";
import type { BuffetPackageBody, BuffetPricesBody } from "./schema";

export const createPackage = (tenantId: string, body: BuffetPackageBody) =>
  api<{ id: string }>(`/tenants/${tenantId}/buffet-packages`, { method: "POST", body });
export const updatePackage = (packageId: string, body: BuffetPackageBody) =>
  api<{ id: string }>(`/buffet-packages/${packageId}`, { method: "PUT", body });
export const setBranchPrices = (branchId: string, packageId: string, body: BuffetPricesBody) =>
  api<{ branchId: string }>(`/branches/${branchId}/buffet-packages/${packageId}/prices`, { method: "PUT", body });
