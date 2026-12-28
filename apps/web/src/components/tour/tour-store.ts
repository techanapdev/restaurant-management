"use client";
import { useCallback, useSyncExternalStore } from "react";

/**
 * Which guide is running and its step, kept for this tab only (sessionStorage) so a tour carries on when
 * staff follow it to the next screen. A tour left alone for half an hour is dropped: it would otherwise
 * pop up again the next time someone opens that screen.
 */
const KEY = "rm:tour";
const OFFER_KEY = (screen: string) => `rm:tour-offered:${screen}`;
const EVENT = "rm:tour";
const STALE_MS = 30 * 60_000;

export interface RunningTour {
  id: string;
  step: number;
  /** The step is on another screen and staff haven't got there yet. */
  leaving?: boolean;
}

const subscribe = (cb: () => void) => {
  window.addEventListener(EVENT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(EVENT, cb);
    window.removeEventListener("storage", cb);
  };
};

function read(): string | null {
  try {
    const raw = sessionStorage.getItem(KEY);
    if (!raw) return null;
    const saved = JSON.parse(raw) as RunningTour & { at: number };
    return Date.now() - saved.at > STALE_MS ? null : raw;
  } catch {
    return null; // storage blocked (private mode) or a value we didn't write
  }
}

export function setRunningTour(tour: RunningTour | null) {
  try {
    if (tour) sessionStorage.setItem(KEY, JSON.stringify({ ...tour, at: Date.now() }));
    else sessionStorage.removeItem(KEY);
  } catch {
    // No storage: the tour still runs on this screen, it just won't follow to the next one.
  }
  window.dispatchEvent(new Event(EVENT));
}

/** The running tour, or null. Null on the server, so nothing flashes before the page knows. */
export function useRunningTour(): RunningTour | null {
  const raw = useSyncExternalStore(subscribe, read, () => null);
  if (!raw) return null;
  const { id, step, leaving } = JSON.parse(raw) as RunningTour;
  return { id, step, leaving };
}

/** Whether this device has already been offered the tips for a screen (asked once, then left to the button). */
export function useOffered(screen: string): [boolean, () => void] {
  const offered = useSyncExternalStore(subscribe, () => {
    try { return localStorage.getItem(OFFER_KEY(screen)) !== null; } catch { return true; }
  }, () => true);
  const done = useCallback(() => {
    try { localStorage.setItem(OFFER_KEY(screen), "1"); } catch { /* asked again next time */ }
    window.dispatchEvent(new Event(EVENT));
  }, [screen]);
  return [offered, done];
}
