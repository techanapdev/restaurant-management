"use client";
import { useCallback, useRef } from "react";
import { newId } from "@rm/restaurant";

/**
 * Stable id for "the same request again": `keyFor(intent)` returns the same id
 * while the intent is unchanged, so a retry after a timeout can't apply twice.
 * Call `settle()` once the server has answered, to start fresh next time.
 */
export function useIdempotencyKey() {
  const current = useRef<{ intent: string; id: string } | null>(null);
  const keyFor = useCallback((intent: string) => {
    if (current.current?.intent !== intent) current.current = { intent, id: newId() };
    return current.current.id;
  }, []);
  const settle = useCallback(() => {
    current.current = null;
  }, []);
  return { keyFor, settle };
}
