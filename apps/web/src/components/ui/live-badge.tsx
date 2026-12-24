"use client";
import { useOnline } from "@/hooks/use-online";
import type { LiveState } from "@/hooks/use-live-query";
import { Badge } from "./badge";

const LABELS: Record<LiveState, string> = {
  live: "เชื่อมต่อสด",
  polling: "อัปเดตทุก 30 วินาที",
  connecting: "กำลังเชื่อมต่อ…",
};

/** Shows whether a screen is receiving live updates or falling back to polling. */
export function LiveBadge({ state }: { state: LiveState }) {
  if (!useOnline()) return <Badge tone="warn" dot>เน็ตหลุด</Badge>;
  return <Badge tone={state === "live" ? "success" : "warn"} dot>{LABELS[state]}</Badge>;
}
