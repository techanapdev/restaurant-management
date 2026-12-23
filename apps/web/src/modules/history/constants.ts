import { HISTORY_EVENTS, type HistoryEvent } from "@rm/restaurant";
import type { HistoryFilter } from "./schema";

export const PAGE_SIZE = 30;

const EVENTS = Object.keys(HISTORY_EVENTS) as HistoryEvent[];
/** `money` = everything that moves money or bills (the first view); `all` adds prices and roles. */
export const HISTORY_TYPES = ["money", "all", ...EVENTS] as const;
export type HistoryType = (typeof HISTORY_TYPES)[number];
export const TYPE_OPTIONS: ReadonlyArray<{ value: HistoryType; label: string }> = [
  { value: "money", label: "บิล เงิน และส่วนลด" },
  { value: "all", label: "ทั้งหมด" },
  ...EVENTS.map((e) => ({ value: e, label: HISTORY_EVENTS[e] })),
];

/** Address parameters for a filter; also what "load more" sends. */
export function filterParams(filter: HistoryFilter): URLSearchParams {
  const q = new URLSearchParams({ from: filter.from, to: filter.to, type: filter.type });
  if (filter.branch) q.set("branch", filter.branch);
  if (filter.person) q.set("person", filter.person);
  return q;
}
