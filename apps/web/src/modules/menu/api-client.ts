import { api } from "@/lib/api/client";
import type { BulkEditBody, MenuItemBody, MenuTimeBody, ModifierGroupBody } from "./schema";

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

export const createMenuItem = (tenantId: string, body: MenuItemBody) =>
  api<{ id: string }>(`/tenants/${tenantId}/menu-items`, { method: "POST", body });
export const updateMenuItem = (itemId: string, body: MenuItemBody) =>
  api<{ id: string }>(`/menu-items/${itemId}`, { method: "PUT", body });
export const bulkEditMenu = (tenantId: string, body: BulkEditBody) =>
  api<{ count: number }>(`/tenants/${tenantId}/menu-items/bulk`, { method: "POST", body });
/** `timeId` null adds one. */
export const saveMenuTime = (tenantId: string, timeId: string | null, body: MenuTimeBody) =>
  api<{ id: string }>(`/tenants/${tenantId}/menu-times${timeId ? `/${timeId}` : ""}`, { method: timeId ? "PUT" : "POST", body });
export const deleteMenuTime = (tenantId: string, timeId: string) =>
  api<{ id: string }>(`/tenants/${tenantId}/menu-times/${timeId}`, { method: "DELETE" });
export const createMenuCategory = (tenantId: string, name: string) =>
  api<{ id: string; name: string }>(`/tenants/${tenantId}/menu-categories`, { method: "POST", body: { name } });
