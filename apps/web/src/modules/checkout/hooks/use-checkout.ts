"use client";
import { useActionRunner } from "@/hooks/use-action-runner";
import { useLiveQuery } from "@/hooks/use-live-query";
import { fetchCheckout } from "../api-client";

/** A party's bills and payments, kept live, with a runner for changes. */
export function useCheckout(sessionId: string, branchId: string) {
  const { data: checkout, error, setError, live, reload } = useLiveQuery(
    sessionId,
    (signal) => fetchCheckout(sessionId, signal),
    {
      channel: `checkout:${sessionId}`,
      tables: ["bills", "payments", "order_items", "table_sessions", "session_promo_codes"],
      filter: `branch_id=eq.${branchId}`,
    },
  );
  const { busy, run } = useActionRunner(setError, reload);
  return { checkout, error, live, busy, run, reload, dismissError: () => setError(null) };
}
