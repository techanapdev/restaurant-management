"use client";
import { useActionRunner } from "@/hooks/use-action-runner";
import { useLiveQuery } from "@/hooks/use-live-query";
import { fetchReservations } from "../api-client";

/** One day's bookings at a branch, kept live (new online bookings appear by themselves). */
export function useDayReservations(branchId: string, date: string) {
  const { data, error, setError, live, reload } = useLiveQuery(
    `${branchId}:${date}`,
    (signal) => fetchReservations(branchId, date, signal),
    { channel: `reservations:${branchId}:${date}`, tables: ["reservations"], filter: `branch_id=eq.${branchId}` },
  );
  const { busy, run } = useActionRunner(setError, reload);
  return { day: data, error, live, busy, run, reload, dismissError: () => setError(null) };
}
