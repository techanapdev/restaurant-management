import "server-only";
import type { Database } from "@rm/db";
import type { SupabaseClient } from "@supabase/supabase-js";
import { rows, unwrap } from "@/lib/api/route";
import type { RequestTransferBody, StaffTransfer, StaffTransfersData, TransferOptions } from "../schema";

/**
 * Staff moves and loans between branches. The database decides who may ask,
 * approve or cancel (public.request_staff_transfer and friends); these only
 * map shapes.
 */
type Db = SupabaseClient<Database>;

export async function listTransfers(db: Db, tenantId: string): Promise<StaffTransfer[]> {
  return rows(await db.rpc("staff_transfer_list", { p_tenant: tenantId })).map((t) => ({
    id: t.id,
    kind: t.kind,
    status: t.status,
    userId: t.user_id,
    userName: t.user_name,
    roleName: t.role_name,
    fromBranchId: t.from_branch_id,
    fromBranchName: t.from_branch_name,
    toBranchId: t.to_branch_id,
    toBranchName: t.to_branch_name,
    startsOn: t.starts_on,
    endsOn: t.ends_on,
    note: t.note,
    decisionNote: t.decision_note,
    requestedByName: t.requested_by_name,
    requestedAt: t.requested_at,
    decidedByName: t.decided_by_name,
    decidedAt: t.decided_at,
    canDecide: t.can_decide,
    canCancel: t.can_cancel,
  }));
}

export async function getTransferOptions(db: Db, tenantId: string): Promise<TransferOptions> {
  return unwrap(await db.rpc("staff_transfer_options", { p_tenant: tenantId })) as unknown as TransferOptions;
}

export async function getStaffTransfers(db: Db, tenantId: string): Promise<StaffTransfersData> {
  const [transfers, options] = await Promise.all([listTransfers(db, tenantId), getTransferOptions(db, tenantId)]);
  return { transfers, options };
}

export async function requestTransfer(db: Db, body: RequestTransferBody) {
  const id = unwrap(
    await db.rpc("request_staff_transfer", {
      p_user: body.userId,
      p_from_branch: body.fromBranchId,
      p_to_branch: body.toBranchId,
      p_kind: body.kind,
      p_starts_on: body.kind === "loan" ? body.startsOn : undefined,
      p_ends_on: body.kind === "loan" ? body.endsOn : undefined,
      p_note: body.note || undefined,
    }),
  );
  return { id };
}

export async function decideTransfer(db: Db, requestId: string, approve: boolean, note?: string) {
  unwrap(await db.rpc("decide_staff_transfer", { p_request: requestId, p_approve: approve, p_note: note || undefined }));
  return { id: requestId };
}

export async function cancelTransfer(db: Db, requestId: string) {
  unwrap(await db.rpc("cancel_staff_transfer", { p_request: requestId }));
  return { id: requestId };
}
