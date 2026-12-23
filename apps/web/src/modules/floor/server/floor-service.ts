import "server-only";
import type { Database } from "@rm/db";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ApiError } from "@/lib/api/errors";
import { rows, unwrap } from "@/lib/api/route";
import { menuImageUrl } from "@/lib/images/urls";
import { assertBranchAccess } from "@/lib/api/access";
import type { AssetBody, CreateAreaBody, Floor, OpenSessionBody, SaveAreaBody, SessionOrder, SplitBody, UpdateGuestsBody } from "../schema";

type Db = SupabaseClient<Database>;

/*
 * Table sessions are changed only through database functions, which check
 * permissions, lock the tables and keep labels/guests consistent. These
 * services are thin adapters from the API shape to those functions.
 */

export async function getFloor(db: Db, branchId: string): Promise<Floor> {
  await assertBranchAccess(db, branchId, "table.read");
  const floor = unwrap(await db.rpc("branch_floor", { p_branch: branchId })) as unknown as Floor;
  return { ...floor, assets: floor.assets.map((a) => ({ ...a, imageUrl: a.imagePath && menuImageUrl(a.imagePath) })) };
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

export async function removeTable(db: Db, sessionId: string, tableId: string) {
  unwrap(await db.rpc("remove_table_from_session", { p_session: sessionId, p_table_id: tableId }));
  return { id: sessionId };
}

export async function moveTable(db: Db, sessionId: string, fromTableId: string, toTableId: string) {
  unwrap(await db.rpc("move_session_table", { p_session: sessionId, p_from: fromTableId, p_to: toTableId }));
  return { id: sessionId };
}

/** The party's orders, oldest first, without cancelled items (RLS: order.read at the branch). */
export async function listSessionOrders(db: Db, sessionId: string): Promise<SessionOrder[]> {
  const orders = rows(
    await db.from("orders").select("id, created_at, order_items(name, qty, unit_price, status)").eq("session_id", sessionId).order("created_at"),
  );
  return orders.flatMap((o) => {
    const items = o.order_items.filter((i) => i.status !== "voided");
    if (items.length === 0) return [];
    return [{
      id: o.id, createdAt: o.created_at,
      items: items.map((i) => ({ name: i.name, qty: i.qty })),
      amount: items.reduce((sum, i) => sum + i.qty * Number(i.unit_price), 0),
    }];
  });
}

export async function splitSession(db: Db, sessionId: string, body: SplitBody) {
  const id = unwrap(
    await db.rpc("split_table_session", {
      p_session: sessionId, p_table_ids: body.tableIds, p_order_ids: body.orderIds,
      p_guests_adult: body.guestsAdult, p_guests_child: body.guestsChild,
    }),
  );
  return { id };
}

export async function closeSession(db: Db, sessionId: string) {
  unwrap(await db.rpc("close_table_session", { p_session: sessionId }));
  return { id: sessionId };
}

export async function rotateTableQr(db: Db, tableId: string) {
  const qrToken = unwrap(await db.rpc("rotate_table_qr", { p_table: tableId }));
  return { qrToken };
}

/** Remove a table from the branch for good (past sales keep it). */
export async function deleteTable(db: Db, tableId: string) {
  unwrap(await db.rpc("retire_dining_table", { p_table: tableId }));
  return { id: tableId };
}

// --- The shop's own assets (RLS: table.manage at any of its branches) ---------

const assetRow = ({ w, h, imagePath, ...a }: AssetBody) => ({ ...a, width_cm: w, height_cm: h, image_path: imagePath });

export async function createAsset(db: Db, tenantId: string, body: AssetBody) {
  return unwrap(await db.from("floor_assets").insert({ tenant_id: tenantId, ...assetRow(body) }).select("id").single());
}

async function changeAsset(db: Db, assetId: string, patch: Partial<ReturnType<typeof assetRow>> & { active?: boolean }) {
  const changed = rows(await db.from("floor_assets").update(patch).eq("id", assetId).select("id"));
  if (!changed[0]) throw ApiError.notFound("ไม่พบของชิ้นนี้");
  return changed[0];
}
export const updateAsset = (db: Db, assetId: string, body: AssetBody) => changeAsset(db, assetId, assetRow(body));
/** Out of the library; plans that already use it keep showing it. */
export const deleteAsset = (db: Db, assetId: string) => changeAsset(db, assetId, { active: false });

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
