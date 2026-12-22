import { api } from "@/lib/api/client";
import type { PosConfig, PosMenu } from "./schema";

export const fetchPosConfig = (branchId: string, signal?: AbortSignal) =>
  api<PosConfig>(`/branches/${branchId}/pos-config`, { signal });

export const fetchMenu = (branchId: string, signal?: AbortSignal) =>
  api<PosMenu>(`/branches/${branchId}/menu`, { signal });
