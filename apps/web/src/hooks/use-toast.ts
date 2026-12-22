"use client";
import { useCallback, useEffect, useState } from "react";

/** A short-lived status message: `show(text)` replaces it, it clears itself after `ms`. */
export function useToast(ms = 3000) {
  const [message, setMessage] = useState<string | null>(null);
  useEffect(() => {
    if (!message) return;
    const t = setTimeout(() => setMessage(null), ms);
    return () => clearTimeout(t);
  }, [message, ms]);
  const show = useCallback((text: string) => setMessage(text), []);
  return { message, show };
}
