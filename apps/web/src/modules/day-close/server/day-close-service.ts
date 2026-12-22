import "server-only";
import type { Database, Json } from "@rm/db";
import type { SupabaseClient } from "@supabase/supabase-js";
import { unwrap } from "@/lib/api/route";
import type { CloseDayBody, CountBody, DayClose, DayCloseStatus, MovementBody } from "../schema";

type Db = SupabaseClient<Database>;

/** Open drawer, today's running totals, whether today is closed (dayclose.perform or report.read). */
export async function getDayCloseStatus(db: Db, branchId: string): Promise<DayCloseStatus> {
  return unwrap(await db.rpc("day_close_status", { p_branch: branchId })) as unknown as DayCloseStatus;
}

/** Past closes, newest first, with their drawers. */
export async function getDayCloseHistory(db: Db, branchId: string, limit = 60): Promise<DayClose[]> {
  return unwrap(await db.rpc("day_close_history", { p_branch: branchId, p_limit: limit })) as unknown as DayClose[];
}

export async function openDrawer(db: Db, branchId: string, openingFloat: number) {
  const id = unwrap(await db.rpc("open_cash_drawer", { p_branch: branchId, p_float: openingFloat }));
  return { id };
}

export async function recordMovement(db: Db, branchId: string, m: MovementBody) {
  const id = unwrap(await db.rpc("record_cash_movement", {
    p_id: m.id, p_branch: branchId, p_kind: m.kind, p_amount: m.amount, p_reason: m.reason,
  }));
  return { id };
}

export async function closeDrawer(db: Db, branchId: string, c: CountBody) {
  const id = unwrap(await db.rpc("close_cash_drawer", {
    p_branch: branchId, p_counted: c.counted, p_denominations: (c.denominations ?? undefined) as Json | undefined,
    p_note: c.note ?? undefined,
  }));
  return { id };
}

export async function closeDay(db: Db, branchId: string, c: CloseDayBody) {
  const id = unwrap(await db.rpc("close_day", {
    p_branch: branchId, p_counted: c.counted ?? undefined,
    p_denominations: (c.denominations ?? undefined) as Json | undefined, p_note: c.note ?? undefined,
  }));
  return { id };
}

export async function printZReport(db: Db, closeId: string, text: string) {
  const id = unwrap(await db.rpc("print_z_report", { p_day_close: closeId, p_text: text }));
  return { id };
}
