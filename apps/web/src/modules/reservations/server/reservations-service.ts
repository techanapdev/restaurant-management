import "server-only";
import type { Database } from "@rm/db";
import type { SupabaseClient } from "@supabase/supabase-js";
import { assertBranchAccess } from "@/lib/api/access";
import { ApiError } from "@/lib/api/errors";
import { rows, unwrap } from "@/lib/api/route";
import { DEFAULT_SETTINGS, type ReservationSettings } from "../constants";
import type { DayReservations, FreeTable, Reservation, ReservationsPage, SettingsBody, StaffBookingBody, StatusBody } from "../schema";

type Db = SupabaseClient<Database>;

/*
 * Staff side of reservations. Reads go through RLS (table.read at the branch); every
 * change is a database function that checks the permission and the no-double-booking rule.
 */

const SELECT = "id, party, starts_at, ends_at, status, source, name, phone, note, session_id, floor_areas(name), reservation_tables(dining_tables(id, label))";

type Row = {
  id: string; party: number; starts_at: string; ends_at: string; status: string; source: string;
  name: string | null; phone: string | null; note: string | null; session_id: string | null;
  floor_areas: { name: string } | null;
  reservation_tables: { dining_tables: { id: string; label: string } | null }[];
};

const toReservation = (r: Row): Reservation => ({
  id: r.id, party: r.party, startsAt: r.starts_at, endsAt: r.ends_at,
  status: r.status as Reservation["status"], source: r.source as Reservation["source"],
  name: r.name, phone: r.phone, note: r.note, sessionId: r.session_id, area: r.floor_areas?.name ?? null,
  tables: r.reservation_tables.flatMap((t) => (t.dining_tables ? [t.dining_tables] : []))
    .sort((a, b) => a.label.localeCompare(b.label, "th", { numeric: true })),
});

/** One Bangkok day of the branch's bookings, earliest first. */
export async function listReservations(db: Db, branchId: string, date: string): Promise<DayReservations> {
  await assertBranchAccess(db, branchId, "table.read");
  const from = `${date}T00:00:00+07:00`;
  const to = new Date(new Date(from).getTime() + 86_400_000).toISOString();
  const [data, settings] = await Promise.all([
    db.from("reservations").select(SELECT)
      .eq("branch_id", branchId).gte("starts_at", from).lt("starts_at", to)
      .order("starts_at").limit(500),
    getSettings(db, branchId),
  ]);
  return {
    graceMinutes: settings.graceMinutes,
    durationMinutes: settings.durationMinutes,
    reservations: (rows(data) as unknown as Row[]).map(toReservation),
  };
}

export async function getSettings(db: Db, branchId: string): Promise<ReservationSettings> {
  const row = unwrap(await db.from("reservation_settings").select("*").eq("branch_id", branchId).maybeSingle());
  if (!row) return DEFAULT_SETTINGS;
  return {
    enabled: row.enabled, slotMinutes: row.slot_minutes as ReservationSettings["slotMinutes"],
    durationMinutes: row.duration_minutes, openTime: row.open_time.slice(0, 5), lastTime: row.last_time.slice(0, 5),
    days: row.days, maxParty: row.max_party, minLeadMinutes: row.min_lead_minutes, maxDaysAhead: row.max_days_ahead,
    graceMinutes: row.grace_minutes, note: row.note,
  };
}

/** Owner page: the branch's settings and its next 200 bookings. */
export async function getReservationsPage(db: Db, branchId: string): Promise<ReservationsPage> {
  await assertBranchAccess(db, branchId, "branch.settings");
  const [branch, settings, upcoming] = await Promise.all([
    db.from("branches").select("name").eq("id", branchId).single(),
    getSettings(db, branchId),
    db.from("reservations").select(SELECT).eq("branch_id", branchId)
      .gte("starts_at", new Date(Date.now() - 3 * 3_600_000).toISOString())
      .order("starts_at").limit(200),
  ]);
  return {
    branchName: unwrap(branch)?.name ?? "",
    settings,
    upcoming: (rows(upcoming) as unknown as Row[]).map(toReservation),
  };
}

export async function saveSettings(db: Db, branchId: string, body: SettingsBody) {
  unwrap(await db.rpc("save_reservation_settings", { p_branch: branchId, p_settings: body }));
  return { saved: true };
}

export async function freeTables(db: Db, branchId: string, startsAt: string, minutes?: number): Promise<FreeTable[]> {
  return unwrap(await db.rpc("reservation_free_tables", {
    p_branch: branchId, p_starts_at: startsAt, p_minutes: minutes,
  })) as unknown as FreeTable[];
}

export async function createReservation(db: Db, branchId: string, body: StaffBookingBody) {
  const id = unwrap(await db.rpc("create_reservation", {
    p_branch: branchId,
    p_starts_at: body.startsAt,
    p_party: body.party,
    p_name: body.name,
    p_phone: body.phone ?? "", // optional for phone bookings; empty = none
    p_table_ids: body.tableIds?.length ? body.tableIds : undefined,
    p_minutes: body.minutes,
    p_note: body.note || undefined,
  }));
  return { id };
}

export async function setStatus(db: Db, reservationId: string, body: StatusBody) {
  unwrap(await db.rpc("set_reservation_status", { p_id: reservationId, p_status: body.status }));
  return { id: reservationId, status: body.status };
}

export async function seat(db: Db, reservationId: string) {
  const sessionId = unwrap(await db.rpc("seat_reservation", { p_id: reservationId }));
  if (!sessionId) throw ApiError.notFound("ไม่พบการจองนี้");
  return { sessionId };
}
