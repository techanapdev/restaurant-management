import { api } from "@/lib/api/client";
import type {
  Availability, BookingDetails, DayReservations, FreeTable, OnlineBookingBody, SettingsBody, StaffBookingBody, StatusBody,
} from "./schema";

// --- Public booking page ------------------------------------------------------

export const fetchAvailability = (branchId: string, date: string, party: number, signal?: AbortSignal) =>
  api<Availability>(`/book/${branchId}/availability?date=${date}&party=${party}`, { signal });

export const bookOnline = (branchId: string, body: OnlineBookingBody) =>
  api<{ token: string | null; startsAt: string; party: number }>(`/book/${branchId}`, { method: "POST", body });

export const fetchBooking = (token: string, signal?: AbortSignal) => api<BookingDetails>(`/book/r/${token}`, { signal });

export const cancelBooking = (token: string) => api<BookingDetails>(`/book/r/${token}`, { method: "DELETE" });

// --- Staff ------------------------------------------------------------------------

export const fetchReservations = (branchId: string, date: string, signal?: AbortSignal) =>
  api<DayReservations>(`/branches/${branchId}/reservations?date=${date}`, { signal });

export const createReservation = (branchId: string, body: StaffBookingBody) =>
  api<{ id: string }>(`/branches/${branchId}/reservations`, { method: "POST", body });

export const fetchFreeTables = (branchId: string, startsAt: string, minutes: number | undefined, signal?: AbortSignal) =>
  api<FreeTable[]>(
    `/branches/${branchId}/reservations/free-tables?startsAt=${encodeURIComponent(startsAt)}${minutes ? `&minutes=${minutes}` : ""}`,
    { signal },
  );

export const setReservationStatus = (reservationId: string, status: StatusBody["status"]) =>
  api<{ id: string }>(`/reservations/${reservationId}`, { method: "PATCH", body: { status } satisfies StatusBody });

export const seatReservation = (reservationId: string) =>
  api<{ sessionId: string }>(`/reservations/${reservationId}/seat`, { method: "POST" });

export const saveReservationSettings = (branchId: string, body: SettingsBody) =>
  api<{ saved: true }>(`/branches/${branchId}/reservation-settings`, { method: "PUT", body });
