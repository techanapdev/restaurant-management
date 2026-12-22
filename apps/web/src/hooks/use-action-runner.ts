"use client";
import { useCallback, useState } from "react";

/**
 * Run server changes one at a time: tracks `busy`, turns failures into an
 * error message, and calls `after` (usually a reload) either way.
 */
export function useActionRunner(onError: (message: string | null) => void, after: () => void) {
  const [busy, setBusy] = useState(false);
  const run = useCallback(
    async <T,>(change: () => Promise<T>): Promise<T | undefined> => {
      setBusy(true);
      try {
        const result = await change();
        onError(null);
        return result;
      } catch (err) {
        onError(err instanceof Error ? err.message : "ทำรายการไม่สำเร็จ");
        return undefined;
      } finally {
        setBusy(false);
        after();
      }
    },
    [onError, after],
  );
  return { busy, run };
}
