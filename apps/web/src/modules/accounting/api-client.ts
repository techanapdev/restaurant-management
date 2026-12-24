import { api } from "@/lib/api/client";
import type { AccountingRow } from "./schema";

export const getMonth = (branchId: string, month: string) => api<AccountingRow[]>(`/branches/${branchId}/accounting?month=${month}`);
