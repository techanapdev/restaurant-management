import { api } from "@/lib/api/client";
import type { LoyaltyBody, PresetBody } from "./schema";

export const createPreset = (tenantId: string, body: PresetBody) =>
  api<{ id: string }>(`/tenants/${tenantId}/discount-presets`, { method: "POST", body });
export const updatePreset = (presetId: string, body: PresetBody) =>
  api<{ id: string }>(`/discount-presets/${presetId}`, { method: "PUT", body });
export const deletePreset = (presetId: string) => api<{ id: string }>(`/discount-presets/${presetId}`, { method: "DELETE" });
export const saveLoyalty = (tenantId: string, body: LoyaltyBody) =>
  api<{ tenantId: string }>(`/tenants/${tenantId}/loyalty`, { method: "PUT", body });
