"use client";
import { useEffect } from "react";

/** Keep this page on the device, so a kitchen screen that restarts without internet opens again. */
export function useKeepOffline(path: string) {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator) || !navigator.onLine) return;
    void navigator.serviceWorker.ready.then((r) => r.active?.postMessage({ type: "keep", urls: [path] }));
  }, [path]);
}
