// The edit history: who cancelled or changed what. Read-only; the database
// (public.edit_history) checks audit.read and decides which fields may be shown.
import { z } from "zod";
import { addDays, todayIn } from "@rm/platform/staff-transfers";
import type { HistoryRow } from "@rm/restaurant";
import { Id } from "@/lib/schemas";
import { HISTORY_TYPES } from "./constants";

/** Days shown before a range is picked. */
const DEFAULT_DAYS = 7;
const MAX_DAYS = 366;

const Fields = {
  from: z.iso.date(),
  to: z.iso.date(),
  branch: Id.optional(),
  person: Id.optional(),
  type: z.enum(HISTORY_TYPES).default("money"),
};
export const HistoryQuery = z.object({ ...Fields, before: z.coerce.number().int().positive().optional() });
export type HistoryQuery = z.infer<typeof HistoryQuery>;
export type HistoryFilter = Omit<HistoryQuery, "before">;

/** The page's address: anything unusable falls back to the last seven days of everything about money. */
export function parseFilter(params: Record<string, string | string[] | undefined>, today = todayIn()): HistoryFilter {
  const raw = z.object({
    from: Fields.from.optional().catch(undefined),
    to: Fields.to.optional().catch(undefined),
    branch: Fields.branch.catch(undefined),
    person: Fields.person.catch(undefined),
    type: Fields.type.catch("money"),
  }).parse(params);
  const to = raw.to && raw.to < today ? raw.to : today;
  const from = raw.from && raw.from <= to ? raw.from : addDays(to, 1 - DEFAULT_DAYS);
  const earliest = addDays(to, 1 - MAX_DAYS);
  return { ...raw, from: from < earliest ? earliest : from, to };
}

export interface HistoryPage {
  rows: HistoryRow[];
  /** Pass as `before` for the next page; null on the last one. */
  next: number | null;
}

export interface HistorySummary {
  voidedBills: number;
  voidedItems: number;
  voidedAmount: number;
  /** `userId` null = the system. */
  perPerson: Array<{ userId: string | null; name: string | null; voidedBills: number; voidedItems: number; voidedAmount: number }>;
  /** Who can be picked in the filter: the shop's people, past and present, and anyone who changed something in the range. */
  people: Array<{ id: string; name: string }>;
}
