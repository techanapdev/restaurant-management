import { api } from "@/lib/api/client";
import type { AssetBody, CreateAreaBody, Floor, OpenSessionBody, SaveAreaBody, SessionOrder, SplitBody, UpdateGuestsBody } from "./schema";

type Ref = { id: string };

export const fetchFloor = (branchId: string, signal?: AbortSignal) => api<Floor>(`/branches/${branchId}/floor`, { signal });

export const openSession = (branchId: string, body: OpenSessionBody) =>
  api<Ref>(`/branches/${branchId}/table-sessions`, { method: "POST", body });

export const updateGuests = (sessionId: string, body: UpdateGuestsBody) =>
  api<Ref>(`/table-sessions/${sessionId}`, { method: "PATCH", body });

export const addTable = (sessionId: string, tableId: string) =>
  api<Ref>(`/table-sessions/${sessionId}/tables`, { method: "POST", body: { tableId } });

export const mergeSessions = (targetId: string, sourceSessionId: string) =>
  api<Ref>(`/table-sessions/${targetId}/merge`, { method: "POST", body: { sourceSessionId } });

/** The party gives a table back. */
export const removeTable = (sessionId: string, tableId: string) =>
  api<Ref>(`/table-sessions/${sessionId}/tables/${tableId}`, { method: "DELETE" });

export const moveTable = (sessionId: string, fromTableId: string, toTableId: string) =>
  api<Ref>(`/table-sessions/${sessionId}/tables/${fromTableId}`, { method: "PATCH", body: { toTableId } });

export const fetchSessionOrders = (sessionId: string, signal?: AbortSignal) =>
  api<SessionOrder[]>(`/table-sessions/${sessionId}/orders`, { signal });

/** Returns the new party. */
export const splitSession = (sessionId: string, body: SplitBody) =>
  api<Ref>(`/table-sessions/${sessionId}/split`, { method: "POST", body });

export const closeSession = (sessionId: string) => api<Ref>(`/table-sessions/${sessionId}/close`, { method: "POST" });

export const rotateTableQr = (tableId: string) =>
  api<{ qrToken: string }>(`/dining-tables/${tableId}/rotate-qr`, { method: "POST" });

export const deleteTable = (tableId: string) => api<Ref>(`/dining-tables/${tableId}`, { method: "DELETE" });

export const createAsset = (tenantId: string, body: AssetBody) => api<Ref>(`/tenants/${tenantId}/floor-assets`, { method: "POST", body });
export const updateAsset = (assetId: string, body: AssetBody) => api<Ref>(`/floor-assets/${assetId}`, { method: "PUT", body });
export const deleteAsset = (assetId: string) => api<Ref>(`/floor-assets/${assetId}`, { method: "DELETE" });

export const createArea = (branchId: string, body: CreateAreaBody) =>
  api<Ref>(`/branches/${branchId}/floor-areas`, { method: "POST", body });

export const saveArea = (areaId: string, body: SaveAreaBody) =>
  api<{ id: string; version: number }>(`/floor-areas/${areaId}`, { method: "PUT", body });

export const deleteArea = (areaId: string) => api<Ref>(`/floor-areas/${areaId}`, { method: "DELETE" });
