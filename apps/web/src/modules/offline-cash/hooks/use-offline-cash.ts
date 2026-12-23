"use client";
import { useSyncExternalStore } from "react";
import { INITIAL_STATE, offlineCash } from "../lib/offline-cash";

const noop = () => () => {};
const initial = () => INITIAL_STATE;

/** Offline cash on this device: connection, snapshot and payments. See OfflineCash for the behaviour. */
export function useOfflineCash() {
  const box = typeof window === "undefined" ? null : offlineCash();
  return useSyncExternalStore(box?.subscribe ?? noop, box?.getSnapshot ?? initial, initial);
}
