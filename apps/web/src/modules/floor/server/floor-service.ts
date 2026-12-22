import "server-only";
import type { Database } from "@rm/db";
import type { SupabaseClient } from "@supabase/supabase-js";
import { unwrap } from "@/lib/api/route";
import { assertBranchAccess } from "@/lib/api/access";
import type { CreateAreaBody, Floor, OpenSessionBody, SaveAreaBody, UpdateGuestsBody } from "../schema";

type Db = SupabaseClient<Database>;

/*
 * Table sessions are changed only through database functions, which check
 * permissions, lock the tables and keep labels/guests consistent. These
 * services are thin adapters from the API shape to those functions.
 */

export async function getFloor(db: Db, branchId: string): Promise<Floor> {
  await assertBranchAccess(db, branchId, "table.read");
  return unwrap(await db.rpc("branch_floor", { p_branch: branchId })) as unknown as Floor;
}

export async function openSession(db: Db, branchId: string, body: OpenSessionBody) {
  const id = unwrap(
    await db.rpc("open_table_session", {
      p_branch: branchId,
      p_table_ids: body.tableIds,
      p_guests_adult: body.guestsAdult,
      p_guests_child: body.guestsChild ?? 0,
      p_buffet_package_id: body.buffetPackageId ?? undefined,
    }),
  );
  return { id };
}

export async function updateGuests(db: Db, sessionId: string, body: UpdateGuestsBody) {
  unwrap(
    await db.rpc("update_session_guests", {
      p_session: sessionId,
      p_guests_adult: body.guestsAdult,
      p_guests_child: body.guestsChild,
    }),
  );
  return { id: sessionId };
}

export async function addTable(db: Db, sessionId: string, tableId: string) {
  unwrap(await db.rpc("add_table_to_session", { p_session: sessionId, p_table_id: tableId }));
  return { id: sessionId };
}

export async function mergeSessions(db: Db, targetId: string, sourceId: string) {
  unwrap(await db.rpc("merge_table_sessions", { p_target: targetId, p_source: sourceId }));
  return { id: targetId };
}

export async function closeSession(db: Db, sessionId: string) {
  unwrap(await db.rpc("close_table_session", { p_session: sessionId }));
  return { id: sessionId };
}

export async function rotateTableQr(db: Db, tableId: string) {
  const qrToken = unwrap(await db.rpc("rotate_table_qr", { p_table: tableId }));
  return { qrToken };
}

// --- Floor plan ---------------------------------------------------------------

export async function createArea(db: Db, branchId: string, body: CreateAreaBody) {
  return unwrap(
    await db.rpc("create_floor_area", { p_branch: branchId, p_name: body.name, p_width: body.width, p_height: body.height }),
  ) as unknown as { id: string };
}

/** Replace an area's drawing; 409 when someone saved it since `body.version`. */
export async function saveArea(db: Db, areaId: string, body: SaveAreaBody) {
  const { version, elements, tables, ...area } = body;
  return unwrap(
    await db.rpc("save_floor_area", {
      p_area: areaId,
      p_version: version,
      p_area_data: area,
      p_elements: elements,
      p_tables: tables,
    }),
  ) as unknown as { id: string; version: number };
}

export async function deleteArea(db: Db, areaId: string) {
  return unwrap(await db.rpc("delete_floor_area", { p_area: areaId })) as unknown as { id: string };
}
