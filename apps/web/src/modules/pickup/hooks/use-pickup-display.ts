"use client";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { newCalls } from "@rm/restaurant";
import { useLiveQuery } from "@/hooks/use-live-query";
import { chimeReady, onChimeChange, playChime, unlockChime } from "@/lib/chime";
import { getPickupDisplay } from "../api-client";
import type { PickupDisplay } from "../schema";

const POLL_MS = 4_000;
/** How long a number just called stands out. */
const FRESH_MS = 12_000;

/** The customer screen: numbers by polling (nobody is signed in), a sound for each new call, and a screen that stays on. */
export function usePickupDisplay(token: string, initial: PickupDisplay) {
  const { data, error } = useLiveQuery(token, (signal) => getPickupDisplay(token, signal), null, POLL_MS, "keep");
  const display = data ?? initial;
  const canSound = useSyncExternalStore(onChimeChange, chimeReady, () => true);
  const seen = useRef<Set<string> | null>(null);
  const [fresh, setFresh] = useState<ReadonlySet<string>>(new Set());

  useEffect(() => {
    const calls = display.called.map((c) => c.call);
    const added = newCalls(seen.current, calls);
    seen.current = new Set(calls);
    if (added.length === 0) return;
    playChime("call");
    setFresh(new Set(added));
  }, [display]);
  useEffect(() => {
    if (fresh.size === 0) return;
    const timer = setTimeout(() => setFresh(new Set()), FRESH_MS);
    return () => clearTimeout(timer);
  }, [fresh]);

  // Keep the screen on. The browser drops the lock whenever the page is hidden.
  useEffect(() => {
    const keepOn = () => {
      if (document.visibilityState === "visible") void navigator.wakeLock?.request("screen").catch(() => undefined);
    };
    keepOn();
    document.addEventListener("visibilitychange", keepOn);
    return () => document.removeEventListener("visibilitychange", keepOn);
  }, []);

  /** From a touch: browsers allow neither sound nor full screen without one. */
  function start() {
    unlockChime();
    void document.documentElement.requestFullscreen?.().catch(() => undefined);
  }

  return { display, offline: error !== null, canSound, fresh, start };
}
