"use client";

import { useEffect } from "react";
import { sendClientError } from "../api-client";

const sent = new WeakSet<object>();

/**
 * For error boundaries (`app/error.tsx`, `app/global-error.tsx`): log the error
 * and send it once to the server, which scrubs it and forwards it to the error
 * tracker if one is set up. Never throws; offline reports are simply lost.
 */
export function useReportError(error: unknown) {
  useEffect(() => {
    console.error(error);
    if (typeof error === "object" && error !== null) {
      if (sent.has(error)) return; // React may run the effect twice for one error
      sent.add(error);
    }
    const e = error instanceof Error ? error : null;
    const digest = e && "digest" in e && typeof e.digest === "string" ? e.digest : undefined;
    void sendClientError({
      name: e?.name.slice(0, 80),
      message: (e?.message ?? String(error)).slice(0, 1000),
      stack: e?.stack?.slice(0, 4000),
      digest: digest?.slice(0, 64),
      // Path only: the query string may hold tokens; the server blanks link tokens too.
      path: window.location.pathname.slice(0, 300),
    }).catch(() => undefined);
  }, [error]);
}
