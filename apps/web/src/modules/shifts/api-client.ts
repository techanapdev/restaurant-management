import { api } from "@/lib/api/client";
import type { ClockResult, DaysQuery, EntryBody, Labour, ShiftBody, ShiftWeek, WageBody } from "./schema";

const at = (branchId: string) => `/branches/${branchId}`;
export const getWeek = (branchId: string, week: string) => api<ShiftWeek>(`${at(branchId)}/shifts?week=${week}`);
export const addShift = (branchId: string, body: ShiftBody) => api<{ id: string }>(`${at(branchId)}/shifts`, { method: "POST", body });
export const updateShift = (branchId: string, id: string, body: ShiftBody) => api<{ id: string }>(`${at(branchId)}/shifts/${id}`, { method: "PUT", body });
export const deleteShift = (branchId: string, id: string) => api<{ id: string }>(`${at(branchId)}/shifts/${id}`, { method: "DELETE" });
export const copyWeek = (branchId: string, week: string) => api<{ added: number }>(`${at(branchId)}/shifts/copy`, { method: "POST", body: { week } });
export const addEntry = (branchId: string, userId: string, body: EntryBody) => api<{ id: string }>(`${at(branchId)}/time-entries`, { method: "POST", body: { ...body, userId } });
export const updateEntry = (branchId: string, id: string, body: EntryBody) => api<{ id: string }>(`${at(branchId)}/time-entries/${id}`, { method: "PUT", body });
export const voidEntry = (branchId: string, id: string, reason: string) => api<{ id: string }>(`${at(branchId)}/time-entries/${id}/void`, { method: "POST", body: { reason } });
export const setWage = (branchId: string, body: WageBody) => api<{ userId: string }>(`${at(branchId)}/wages`, { method: "PUT", body });
export const getLabour = (branchId: string, days: DaysQuery) => api<Labour>(`${at(branchId)}/labour?from=${days.from}&to=${days.to}`);
export const pinClock = (userId: string, pin: string) => api<ClockResult>("/pos-clock", { method: "POST", body: { userId, pin } });
export const clockMe = () => api<ClockResult>("/me/clock", { method: "POST" });
