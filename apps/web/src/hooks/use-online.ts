"use client";
import { useSyncExternalStore } from "react";

const subscribe = (cb: () => void) => {
  window.addEventListener("online", cb);
  window.addEventListener("offline", cb);
  return () => {
    window.removeEventListener("online", cb);
    window.removeEventListener("offline", cb);
  };
};

/** Browser's view of connectivity. A hint only: requests can still fail while "online". */
export const useOnline = () => useSyncExternalStore(subscribe, () => navigator.onLine, () => true);
