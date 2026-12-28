import { api } from "@/lib/api/client";
import type { SearchIndex } from "./schema";

export const getSearchIndex = (tenantId: string, signal?: AbortSignal) =>
  api<SearchIndex>(`/tenants/${tenantId}/search`, { signal });
