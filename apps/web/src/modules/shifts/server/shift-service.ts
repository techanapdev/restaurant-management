import "server-only";
import type { Database } from "@rm/db";
import { shopSpan } from "@rm/restaurant";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { z } from "zod";
import { ApiError } from "@/lib/api/errors";
import { unwrap } from "@/lib/api/route";
import { readDeviceKey } from "@/lib/pos-device";
import { createAdminClient } from "@/lib/supabase/admin";
import type { ClockResult, DaysQuery, EntryBody, Labour, MyWork, ShiftBody, ShiftWeek, WageBody } from "../schema";

type Db = SupabaseClient<Database>;
const NONE = null as unknown as string; // the generated types leave out that these may be null

// The database checks shift.manage at the branch, and rank for hours and wages.

export async function shiftWeek(db: Db, branchId: string, week: string): Promise<ShiftWeek> {
  return unwrap(await db.rpc("branch_shift_week", { p_branch: branchId, p_week: week })) as unknown as ShiftWeek;
}

export async function saveShift(db: Db, branchId: string, id: string | null, body: z.output<typeof ShiftBody>) {
  const saved = unwrap(await db.rpc("save_staff_shift", {
    p_branch: branchId, p_id: id ?? NONE, p_user: body.userId, p_date: body.day, p_start: body.from, p_end: body.to, p_break: body.breakMinutes, p_note: body.note,
  }));
  return { id: saved };
}

export async function deleteShift(db: Db, branchId: string, id: string) {
  unwrap(await db.rpc("delete_staff_shift", { p_branch: branchId, p_id: id }));
  return { id };
}

export async function copyWeek(db: Db, branchId: string, week: string) {
  return { added: unwrap(await db.rpc("copy_shift_week", { p_branch: branchId, p_week: week })) };
}

export async function saveEntry(db: Db, branchId: string, target: { id: string } | { userId: string }, body: z.output<typeof EntryBody>) {
  const span = shopSpan(body.day, body.from, body.to);
  const saved = unwrap(await db.rpc("save_time_entry", {
    p_branch: branchId, p_id: "id" in target ? target.id : NONE, p_user: "userId" in target ? target.userId : NONE,
    p_in: span.from, p_out: span.to, p_break: body.breakMinutes, p_reason: body.reason,
  }));
  return { id: saved };
}

export async function voidEntry(db: Db, branchId: string, id: string, reason: string) {
  unwrap(await db.rpc("void_time_entry", { p_branch: branchId, p_id: id, p_reason: reason }));
  return { id };
}

export async function setWage(db: Db, branchId: string, body: z.output<typeof WageBody>) {
  unwrap(await db.rpc("set_staff_wage", { p_branch: branchId, p_user: body.userId, p_kind: body.kind, p_rate: body.rate as number, p_from: body.from }));
  return { userId: body.userId };
}

export async function branchLabour(db: Db, branchId: string, days: DaysQuery): Promise<Labour> {
  return unwrap(await db.rpc("branch_labour", { p_branch: branchId, p_from: days.from, p_to: days.to })) as unknown as Labour;
}

export async function myWork(db: Db): Promise<MyWork> {
  return unwrap(await db.rpc("my_work")) as unknown as MyWork;
}

/**
 * Clock someone in or out on this registered device. The caller has already proved who they are:
 * by PIN, or by being signed in.
 */
export async function clock(userId: string): Promise<ClockResult> {
  const key = await readDeviceKey();
  if (!key) throw ApiError.forbidden("ลงเวลาได้ที่เครื่องของร้านที่ลงทะเบียนแล้วเท่านั้น");
  return unwrap(await createAdminClient().rpc("staff_clock", { p_device: key.deviceId, p_secret_hash: key.secretHash, p_user: userId })) as unknown as ClockResult;
}
