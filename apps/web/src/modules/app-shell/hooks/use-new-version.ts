"use client";
import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/api/client";

const CHECK_MS = 15 * 60_000;
const REMIND_MS = 60 * 60_000;

/** Is a newer build running than the one this page was loaded from? Asked on a timer and when the screen is looked at again. */
export function useNewVersion() {
  const [available, setAvailable] = useState(false);
  const quietUntil = useRef(0);

  useEffect(() => {
    if (process.env.NODE_ENV !== "production") return;
    let checked = Date.now();
    const check = () => {
      checked = Date.now();
      if (!navigator.onLine || checked < quietUntil.current) return;
      api<{ build: string }>("/version").then(
        ({ build }) => setAvailable(build !== "" && build !== process.env.NEXT_PUBLIC_BUILD),
        () => undefined, // offline or busy: the next check will do
      );
    };
    const onLook = () => {
      if (document.visibilityState === "visible" && Date.now() - checked > 60_000) check();
    };
    const timer = setInterval(check, CHECK_MS);
    document.addEventListener("visibilitychange", onLook);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onLook);
    };
  }, []);

  return {
    available,
    later: () => {
      quietUntil.current = Date.now() + REMIND_MS;
      setAvailable(false);
    },
  };
}
