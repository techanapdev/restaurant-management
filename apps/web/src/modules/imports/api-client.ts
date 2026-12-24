import { IMPORT_BUCKET } from "@rm/platform/imports";
import { api } from "@/lib/api/client";
import type { ApproveImportBody, FoundSheet, ImportFilesBody, ImportMapping, ImportSamples, ImportStepBody, OpenImportBody, OwnerImport, ShopImports } from "./schema";

export const fetchImports = (tenantId: string, signal?: AbortSignal) => api<ShopImports>(`/tenants/${tenantId}/imports`, { signal });
export const openImport = (tenantId: string, body: OpenImportBody) => api<{ id: string }>(`/tenants/${tenantId}/imports`, { method: "POST", body });
export const saveImportFiles = (importId: string, body: ImportFilesBody) => api(`/imports/${importId}/files`, { method: "PUT", body });
export const saveImportMapping = (importId: string, body: ImportMapping) => api(`/imports/${importId}/mapping`, { method: "PUT", body });
/** Reading a big file or bringing in years of sales can take minutes. */
export const takeImportStep = (importId: string, body: ImportStepBody) =>
  api<{ sheets?: FoundSheet[] }>(`/imports/${importId}/steps`, { method: "POST", body, timeoutMs: 300_000 });
export const fetchImportSamples = (importId: string) => api<ImportSamples>(`/imports/${importId}/samples`);
export const askImportApproval = (importId: string) => api(`/imports/${importId}/approval-request`, { method: "POST" });
export const closeImport = (importId: string) => api<{ status: string }>(`/imports/${importId}/close`, { method: "POST" });

export const fetchOwnerImports = (tenantId: string) => api<OwnerImport[]>(`/tenants/${tenantId}/import-approvals`);
export const approveImport = (importId: string, body: ApproveImportBody) => api(`/imports/${importId}/approval`, { method: "POST", body });

/** Straight to the private bucket, whose rules check the shop and the import. Returns the new file's path. */
export async function uploadImportFile(tenantId: string, importId: string, file: File, type: string, contentType: string): Promise<string> {
  const path = `${tenantId}/${importId}/${crypto.randomUUID()}.${type}`;
  const { createClient } = await import("@/lib/supabase/client");
  // Browsers name CSV files in different ways; the bucket takes one.
  const { error } = await createClient().storage.from(IMPORT_BUCKET)
    .upload(path, new Blob([file], { type: contentType }), { contentType, cacheControl: "0", upsert: false });
  if (error) throw new Error(`อัปโหลด ${file.name} ไม่สำเร็จ ลองอีกครั้ง`);
  return path;
}
