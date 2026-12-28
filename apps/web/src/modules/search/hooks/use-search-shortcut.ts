"use client";
import { useEffect, useSyncExternalStore } from "react";
import { isSearchShortcut, searchShortcut, type Shortcut } from "@rm/platform/search";

let cached: Shortcut | undefined;
const deviceShortcut = (): Shortcut => {
  if (!cached) {
    const nav = navigator as Navigator & { userAgentData?: { platform?: string } };
    cached = searchShortcut(nav.userAgentData?.platform || nav.platform || nav.userAgent);
  }
  return cached;
};
const noSubscribe = () => () => {};

/**
 * The search shortcut for this device's system (⌘K on Apple devices, Ctrl+K elsewhere), and calls
 * `onPress` when it is pressed anywhere on the page. Null on the server, so nothing is shown until
 * the browser says which system it is.
 */
export function useSearchShortcut(onPress: () => void): Shortcut | null {
  const shortcut = useSyncExternalStore(noSubscribe, deviceShortcut, () => null);
  useEffect(() => {
    if (!shortcut) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || !isSearchShortcut(e, shortcut)) return;
      e.preventDefault();
      onPress();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [shortcut, onPress]);
  return shortcut;
}
