import "server-only";
import { createHash, randomBytes } from "node:crypto";
import type { Database, Json } from "@rm/db";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ApiError } from "@/lib/api/errors";
import { unwrap } from "@/lib/api/route";
import { SUPABASE_KEY, SUPABASE_URL } from "@/lib/supabase/env";
import type { BranchPrinting, PrintAlerts, PrinterAddress, PrinterBackupBody, StationPrinterBody } from "../schema";

type Db = SupabaseClient<Database>;

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

/** Stations, receipt printer, bridges and the latest jobs (branch.settings). */
export async function getBranchPrinting(db: Db, branchId: string): Promise<BranchPrinting> {
  return unwrap(await db.rpc("branch_printing", { p_branch: branchId })) as unknown as BranchPrinting;
}

/**
 * Add a bridge. The token is random, shown once here and stored only as a
 * SHA-256 hash; losing it means adding a new bridge.
 */
export async function createBridge(db: Db, branchId: string, name: string) {
  const token = randomBytes(32).toString("base64url");
  const id = unwrap(await db.rpc("create_print_bridge", { p_branch: branchId, p_name: name, p_token_hash: sha256(token) }));
  return { id, token };
}

export async function revokeBridge(db: Db, bridgeId: string) {
  unwrap(await db.rpc("revoke_print_bridge", { p_bridge: bridgeId }));
  return { id: bridgeId };
}

export async function setStationPrinter(db: Db, stationId: string, body: StationPrinterBody) {
  unwrap(await db.rpc("set_station_printer", {
    p_station: stationId, p_output: body.output, p_printer: (body.printer ?? null) as Json,
  }));
  return { id: stationId };
}

export async function setReceiptPrinter(db: Db, branchId: string, printer: PrinterAddress | null) {
  unwrap(await db.rpc("set_receipt_printer", { p_branch: branchId, p_printer: printer as Json }));
  return { branchId };
}

export async function printTestPage(db: Db, branchId: string, stationId: string | null) {
  const id = unwrap(await db.rpc("print_test_page", { p_branch: branchId, p_station: stationId ?? undefined }));
  return { id };
}

/** Queue a receipt or tax invoice for the branch's receipt printer (bill.settle). */
export async function printDocument(db: Db, billId: string, text: string, feedback: boolean) {
  const id = unwrap(await db.rpc("print_document", { p_bill: billId, p_text: text, p_feedback: feedback }));
  return { id };
}

export async function setPrinterBackup(db: Db, branchId: string, { printer, backup }: PrinterBackupBody) {
  unwrap(await db.rpc("set_printer_backup", { p_branch: branchId, p_printer: printer, p_backup: backup ?? undefined }));
  return { branchId };
}

// --- When slips do not print (the database decides who may see and do what) -----------

export async function getPrintAlerts(db: Db, branchId: string): Promise<PrintAlerts> {
  return unwrap(await db.rpc("print_alerts", { p_branch: branchId })) as unknown as PrintAlerts;
}

export async function reprintJob(db: Db, jobId: string, again: boolean) {
  return { id: unwrap(await db.rpc("reprint_print_job", { p_job: jobId, p_again: again })) };
}

export async function rerouteJob(db: Db, jobId: string, printer: string) {
  return { id: unwrap(await db.rpc("reroute_print_job", { p_job: jobId, p_printer: printer })) };
}

export async function acknowledgeJobs(db: Db, jobIds: string[]) {
  return { count: unwrap(await db.rpc("acknowledge_print_jobs", { p_jobs: jobIds })) };
}

// --- The bridge (no session; a bearer token instead) ---------------------------------

function bearer(headers: Headers): string {
  const m = /^Bearer ([A-Za-z0-9_-]{20,100})$/.exec(headers.get("authorization") ?? "");
  if (!m) throw new ApiError(401, "unauthenticated", "ต้องมีรหัสตัวเชื่อม");
  return m[1]!;
}

export async function bridgeClaim(db: Db, headers: Headers) {
  return unwrap(await db.rpc("bridge_claim_jobs", { p_token: bearer(headers) }));
}

/** Where the bridge listens for "a slip is waiting", with the same public key the browser uses. */
export async function bridgeChannel(db: Db, headers: Headers) {
  const topic = unwrap(await db.rpc("bridge_nudge_channel", { p_token: bearer(headers) }));
  return { url: `${SUPABASE_URL.replace(/^http/, "ws")}/realtime/v1/websocket`, key: SUPABASE_KEY, topic };
}

export async function bridgeFinish(db: Db, headers: Headers, jobId: string, ok: boolean, error?: string) {
  unwrap(await db.rpc("bridge_finish_job", { p_token: bearer(headers), p_job: jobId, p_ok: ok, p_error: error }));
  return { id: jobId };
}
