import "server-only";
import type { Database, Json } from "@rm/db";
import type { SupabaseClient } from "@supabase/supabase-js";
import { assertBranchAccess } from "@/lib/api/access";
import { ApiError } from "@/lib/api/errors";
import { rows, unwrap } from "@/lib/api/route";
import { QrSettingsBody, type BranchQr, type DecideOrderBody, type SessionQr, type WaitingOrder } from "../schema";

type Db = SupabaseClient<Database>;

/** As app.qr_settings fills them in: a branch that never chose keeps its table stickers. */
const DEFAULTS: QrSettingsBody = { enabled: true, mode: "table", autoPrint: false, confirmFirst: false };

export async function getBranchQr(db: Db, branchId: string): Promise<BranchQr> {
  await assertBranchAccess(db, branchId, "branch.settings");
  const [branch, printer, tables] = await Promise.all([
    db.from("branches").select("settings").eq("id", branchId).maybeSingle(),
    db.rpc("branch_receipt_printer", { p_branch: branchId }),
    db.from("dining_tables").select("id, label, zone, qr_token").eq("branch_id", branchId).eq("active", true),
  ]);
  const found = unwrap(branch);
  if (!found) throw ApiError.notFound("ไม่พบสาขา");
  const saved = (found.settings ?? {}) as { qr?: object };
  return {
    settings: QrSettingsBody.catch(DEFAULTS).parse({ ...DEFAULTS, ...saved.qr }),
    canPrint: unwrap(printer) !== null,
    tables: rows(tables)
      .map((t) => ({ id: t.id, label: t.label, zone: t.zone, qrToken: t.qr_token }))
      .sort((a, b) => a.label.localeCompare(b.label, "th", { numeric: true })),
  };
}

export async function setBranchQr(db: Db, branchId: string, body: QrSettingsBody): Promise<BranchQr> {
  unwrap(await db.rpc("set_branch_qr", { p_branch: branchId, p_settings: body as unknown as Json }));
  return getBranchQr(db, branchId);
}

export async function getSessionQr(db: Db, sessionId: string): Promise<SessionQr> {
  return unwrap(await db.rpc("session_qr", { p_session: sessionId })) as unknown as SessionQr;
}

export async function rotateSessionQr(db: Db, sessionId: string): Promise<SessionQr> {
  unwrap(await db.rpc("rotate_session_qr", { p_session: sessionId }));
  return getSessionQr(db, sessionId);
}

export async function printSessionQr(db: Db, sessionId: string) {
  return { id: unwrap(await db.rpc("print_session_qr", { p_session: sessionId })) };
}

type ItemRow = { id: string; name: string; qty: number; note: string | null; unit_price: number };

/** Oldest first. RLS returns them only to staff who take orders at the branch. */
export async function listWaitingOrders(db: Db, branchId: string): Promise<WaitingOrder[]> {
  const waiting = rows(
    await db.from("qr_order_requests").select("id, session_id, items, note, created_at").eq("branch_id", branchId).eq("status", "waiting")
      .order("created_at").limit(100),
  );
  if (waiting.length === 0) return [];
  const sessions = rows(await db.from("table_sessions").select("id, label").in("id", [...new Set(waiting.map((w) => w.session_id))]));
  const label = new Map(sessions.map((s) => [s.id, s.label]));
  return waiting.map((w) => ({
    id: w.id, sessionId: w.session_id, label: label.get(w.session_id) ?? "", note: w.note, createdAt: w.created_at,
    items: (w.items as unknown as ItemRow[]).map((i) => ({ id: i.id, name: i.name, qty: i.qty, note: i.note, unitPrice: Number(i.unit_price) })),
  }));
}

export async function decideOrder(db: Db, requestId: string, { accept, reason }: DecideOrderBody) {
  return { status: unwrap(await db.rpc("decide_qr_order", { p_request: requestId, p_accept: accept, p_reason: reason ?? undefined })) };
}
