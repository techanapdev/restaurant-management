import { api } from "@/lib/api/client";
import type { Floor, OpenSessionBody, UpdateGuestsBody } from "./schema";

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

export const closeSession = (sessionId: string) => api<Ref>(`/table-sessions/${sessionId}/close`, { method: "POST" });

export const rotateTableQr = (tableId: string) =>
  api<{ qrToken: string }>(`/dining-tables/${tableId}/rotate-qr`, { method: "POST" });
