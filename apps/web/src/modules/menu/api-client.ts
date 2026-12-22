import { api } from "@/lib/api/client";
import type { ModifierGroupBody } from "./schema";

type Result = { imageUrl: string | null };

export const setMenuImage = (itemId: string, path: string) =>
  api<Result>(`/menu-items/${itemId}/image`, { method: "PUT", body: { path } });

export const removeMenuImage = (itemId: string) => api<Result>(`/menu-items/${itemId}/image`, { method: "DELETE" });

export const createModifierGroup = (tenantId: string, body: ModifierGroupBody) =>
  api<{ id: string }>(`/tenants/${tenantId}/modifier-groups`, { method: "POST", body });
export const updateModifierGroup = (groupId: string, body: ModifierGroupBody) =>
  api<{ id: string }>(`/modifier-groups/${groupId}`, { method: "PUT", body });
export const archiveModifierGroup = (groupId: string) =>
  api<{ id: string }>(`/modifier-groups/${groupId}`, { method: "DELETE" });
