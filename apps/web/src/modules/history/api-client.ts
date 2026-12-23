import { api } from "@/lib/api/client";
import { filterParams } from "./constants";
import type { HistoryFilter, HistoryPage } from "./schema";

export function fetchHistory(tenantId: string, filter: HistoryFilter, before: number, signal?: AbortSignal) {
  const q = filterParams(filter);
  q.set("before", String(before));
  return api<HistoryPage>(`/tenants/${tenantId}/history?${q}`, { signal });
}
