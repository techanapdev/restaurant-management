import { api } from "@/lib/api/client";
import type { CloseDayBody, CountBody, DayClose, DayCloseStatus, MovementBody } from "./schema";

const base = (branchId: string) => `/branches/${branchId}`;

export const getStatus = (branchId: string, signal?: AbortSignal) =>
  api<DayCloseStatus>(`${base(branchId)}/day-close`, { signal });
export const getHistory = (branchId: string, signal?: AbortSignal) =>
  api<DayClose[]>(`${base(branchId)}/day-close/history`, { signal });
export const openDrawer = (branchId: string, openingFloat: number) =>
  api<{ id: string }>(`${base(branchId)}/cash-drawer`, { method: "POST", body: { openingFloat } });
export const recordMovement = (branchId: string, body: MovementBody) =>
  api<{ id: string }>(`${base(branchId)}/cash-drawer/movements`, { method: "POST", body });
export const closeDrawer = (branchId: string, body: CountBody) =>
  api<{ id: string }>(`${base(branchId)}/cash-drawer/close`, { method: "POST", body });
export const closeDay = (branchId: string, body: CloseDayBody) =>
  api<{ id: string }>(`${base(branchId)}/day-close`, { method: "POST", body });
/** Queue a Z-report on the branch's receipt printer. */
export const printZReport = (branchId: string, closeId: string, text: string) =>
  api<{ id: string }>(`${base(branchId)}/day-close/${closeId}/print`, { method: "POST", body: { text } });
