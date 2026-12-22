"use client";
import { useEffect } from "react";

/** Register /sw.js (production only) so the app shell opens without a connection. */
export function useServiceWorker() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).catch((err) => {
      console.warn("service worker registration failed", err);
    });
  }, []);
}
