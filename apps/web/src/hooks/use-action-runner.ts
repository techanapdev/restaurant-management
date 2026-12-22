"use client";
import { useCallback, useRef, useState } from "react";

/**
 * Run server changes one at a time: tracks `busy`, turns failures into an
 * error message, and calls `after` (usually a reload) either way. A change
 * started while another is still running is ignored (resolves `undefined`),
 * so a double tap can't send two requests before `busy` disables the button.
 */
export function useActionRunner(onError: (message: string | null) => void, after: () => void) {
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const run = useCallback(
    async <T,>(change: () => Promise<T>): Promise<T | undefined> => {
      if (running.current) return undefined;
      running.current = true;
      setBusy(true);
      try {
        const result = await change();
        onError(null);
        return result;
      } catch (err) {
        onError(err instanceof Error ? err.message : "ทำรายการไม่สำเร็จ");
        return undefined;
      } finally {
        running.current = false;
        setBusy(false);
        after();
      }
    },
    [onError, after],
  );
  return { busy, run };
}
