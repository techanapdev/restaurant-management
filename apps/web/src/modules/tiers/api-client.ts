import { api } from "@/lib/api/client";
import type { MenuBody, MenuSync, TierBody } from "./schema";

type Ref = { id: string };
export const createTier = (tenantId: string, body: TierBody) => api<Ref>(`/tenants/${tenantId}/member-tiers`, { method: "POST", body });
export const updateTier = (tierId: string, body: TierBody) => api<Ref>(`/member-tiers/${tierId}`, { method: "PUT", body });
export const deleteTier = (tierId: string) => api<Ref>(`/member-tiers/${tierId}`, { method: "DELETE" });
export const saveMenu = (tenantId: string, body: MenuBody) => api<Ref>(`/tenants/${tenantId}/line-menus`, { method: "PUT", body });
export const deleteMenu = (menuId: string) => api<Ref>(`/line-menus/${menuId}`, { method: "DELETE" });
export const syncMenus = (tenantId: string) => api<MenuSync>(`/tenants/${tenantId}/line-menus/sync`, { method: "POST" });
