"use client";
import { useCallback, useSyncExternalStore } from "react";

const EVENT = "rm:local-flag";

const subscribe = (cb: () => void) => {
  window.addEventListener("storage", cb);
  window.addEventListener(EVENT, cb);
  return () => {
    window.removeEventListener("storage", cb);
    window.removeEventListener(EVENT, cb);
  };
};

/** A per-device on/off setting persisted in localStorage. */
export function useLocalFlag(key: string, defaultOn: boolean): [boolean, (on: boolean) => void] {
  const value = useSyncExternalStore(
    subscribe,
    () => {
      const v = localStorage.getItem(key);
      return v === null ? defaultOn : v === "on";
    },
    () => defaultOn,
  );
  const set = useCallback(
    (on: boolean) => {
      localStorage.setItem(key, on ? "on" : "off");
      window.dispatchEvent(new Event(EVENT));
    },
    [key],
  );
  return [value, set];
}
