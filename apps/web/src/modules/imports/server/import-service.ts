import "server-only";
import type { Database, Json } from "@rm/db";
import type { SupabaseClient } from "@supabase/supabase-js";
import { IMPORT_BUCKET } from "@rm/platform/imports";
import { ApiError } from "@/lib/api/errors";
import { rows, unwrap } from "@/lib/api/route";
import { createAdminClient } from "@/lib/supabase/admin";
import type { ApproveImportBody, FoundSheet, ImportFilesBody, ImportMapping, ImportSamples, ImportStepBody, OpenImportBody, OwnerImport, ShopImports } from "../schema";
import { runStep, WorkerUnreachable } from "./worker";

type Db = SupabaseClient<Database>;

/** The shop's imports, for the setup team. The database checks the owner has let the caller in. */
export async function listImports(db: Db, tenantId: string): Promise<ShopImports> {
  return unwrap(await db.rpc("setup_imports", { p_tenant: tenantId })) as unknown as ShopImports;
}

export async function openImport(db: Db, tenantId: string, { source }: OpenImportBody) {
  return { id: unwrap(await db.rpc("open_import", { p_tenant: tenantId, p_source: source })) };
}

/** Use these uploads; earlier ones of this import are deleted. */
export async function saveFiles(db: Db, importId: string, { files }: ImportFilesBody) {
  await removeFiles(db, rows(await db.rpc("set_import_files", { p_import: importId, p_files: files })));
  return { id: importId };
}

export async function saveMapping(db: Db, importId: string, mapping: ImportMapping) {
  unwrap(await db.rpc("set_import_mapping", { p_import: importId, p_mapping: mapping as Json }));
  return { id: importId };
}

/**
 * One step of the work. The database gives the signed-in person a one-time ticket, the worker
 * redeems it. Links to the files are made as that person, so Storage's own rules apply too.
 */
export async function takeStep(db: Db, importId: string, body: ImportStepBody): Promise<{ sheets?: FoundSheet[] }> {
  const { ticket, paths } = unwrap(await db.rpc("begin_import_step", {
    p_import: importId, p_step: body.step, ...(body.step === "apply" && { p_entity: body.entity }),
  })) as { ticket: string; paths: string[] };
  try {
    const files: Record<string, string> = {};
    for (const path of paths) {
      const { data } = await db.storage.from(IMPORT_BUCKET).createSignedUrl(path, 120);
      if (!data) throw new ApiError(422, "rule_violation", "ไม่พบไฟล์ที่อัปโหลดไว้ ลองอัปโหลดใหม่");
      files[path] = data.signedUrl;
    }
    return ((await runStep(ticket, files)) ?? {}) as { sheets?: FoundSheet[] };
  } catch (err) {
    // Nothing happens to a step the worker has begun: it lets go by itself.
    await db.rpc("drop_import_step", { p_import: importId });
    if (err instanceof WorkerUnreachable) throw new ApiError(503, "unavailable", err.message || "ระบบนำเข้ายังไม่พร้อม ลองใหม่ในอีกสักครู่");
    throw err;
  }
}

export async function importSamples(db: Db, importId: string): Promise<ImportSamples> {
  return unwrap(await db.rpc("import_samples", { p_import: importId })) as unknown as ImportSamples;
}

export async function askApproval(db: Db, importId: string) {
  unwrap(await db.rpc("ask_import_approval", { p_import: importId }));
  return { id: importId };
}

export async function closeImport(db: Db, importId: string) {
  const { status, paths } = unwrap(await db.rpc("close_import", { p_import: importId })) as { status: string; paths: string[] };
  await removeFiles(db, paths);
  return { status };
}

/** Imports the owner was asked about. */
export async function listOwnerImports(db: Db, tenantId: string): Promise<OwnerImport[]> {
  return unwrap(await db.rpc("owner_imports", { p_tenant: tenantId })) as unknown as OwnerImport[];
}

export async function approveImport(db: Db, importId: string, { checkedAt, members }: ApproveImportBody) {
  unwrap(await db.rpc("approve_import", { p_import: importId, p_checked_at: checkedAt, p_members: members }));
  return { id: importId };
}

/** Daily: end imports nobody touched for a week, and delete files no open import uses. */
export async function cleanUpImports() {
  const db = createAdminClient();
  const paths = rows(await db.rpc("expire_imports"));
  if (paths.length > 0) unwrap(await db.storage.from(IMPORT_BUCKET).remove(paths));
  return { filesDeleted: paths.length };
}

/** A file left behind is not lost track of: the daily job deletes it. */
async function removeFiles(db: Db, paths: string[]) {
  if (paths.length === 0) return;
  const { error } = await db.storage.from(IMPORT_BUCKET).remove(paths);
  if (error) console.error(JSON.stringify({ level: "warn", event: "import_files_not_removed", count: paths.length }));
}
