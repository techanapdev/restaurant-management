"use client";
import { useLiveQuery } from "@/hooks/use-live-query";
import { getPickupQueue } from "../api-client";

/** The branch's queue numbers, kept live. */
export function usePickupQueue(branchId: string) {
  return useLiveQuery(branchId, (signal) => getPickupQueue(branchId, signal), {
    channel: `pickup:${branchId}`, tables: ["pickup_tickets"], filter: `branch_id=eq.${branchId}`,
  });
}
