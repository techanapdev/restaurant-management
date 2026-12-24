"use client";
import { useEffect, useSyncExternalStore } from "react";
import { isLongWait } from "@rm/restaurant";
import { useNow } from "@/hooks/use-now";
import { chimeReady, onChimeChange, playChime, unlockChime } from "@/lib/chime";

/** Sound again this often while someone waits, and once they have waited long. */
const REMIND_MS = 20_000;
const URGENT_MS = 8_000;

/** Something staff must answer, and since when it waits. */
export interface Waiting {
  id: string;
  createdAt: string;
}

/** Keeps calling staff until every waiting order is handled: sound, vibration and the tab's title. */
export function useWaitingAlarm(orders: readonly Waiting[]) {
  const now = useNow(5_000);
  const canSound = useSyncExternalStore(onChimeChange, chimeReady, () => true);
  const any = orders.length > 0;
  const urgent = orders.some((o) => isLongWait(o.createdAt, now));

  useEffect(() => {
    // pointerup, not pointerdown: browsers count a finger as a touch only when it lifts.
    const events = ["pointerup", "keydown"] as const;
    events.forEach((e) => document.addEventListener(e, unlockChime));
    return () => events.forEach((e) => document.removeEventListener(e, unlockChime));
  }, []);

  // The newest order's id: a new one sounds at once, one that was just handled does not.
  const newest = orders.at(-1)?.id;
  useEffect(() => {
    if (newest) playChime();
  }, [newest]);
  useEffect(() => {
    if (!any) return;
    if (urgent) playChime("urgent");
    const timer = setInterval(() => playChime(urgent ? "urgent" : "notice"), urgent ? URGENT_MS : REMIND_MS);
    return () => clearInterval(timer);
  }, [any, urgent]);

  // Seen from another tab too.
  const count = orders.length;
  useEffect(() => {
    if (count === 0) return;
    const title = document.title;
    document.title = `(${count}) รอรับออร์เดอร์`;
    return () => { document.title = title; };
  }, [count]);

  return { now, urgent, canSound };
}
