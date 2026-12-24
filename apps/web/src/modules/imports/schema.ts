import { z } from "zod";
import { IMPORT_ENTITIES, IMPORT_SOURCES, type ImportEntity, type ImportProblem, type ImportSource, type SheetChoice } from "@rm/platform/imports";
import { Id } from "@/lib/schemas";

export const ImportParams = z.object({ importId: Id });
export const OpenImportBody = z.object({ source: z.enum(IMPORT_SOURCES) });
export type OpenImportBody = z.infer<typeof OpenImportBody>;

/** Files already in the private bucket. The database checks they are there and belong to this import. */
export const ImportFilesBody = z.object({
  files: z.array(z.object({
    path: z.string().max(200),
    name: z.string().regex(/^[a-z0-9_]{1,30}\.(csv|xlsx)$/),
    label: z.string().trim().min(1).max(120),
  })).min(1).max(4),
});
export type ImportFilesBody = z.infer<typeof ImportFilesBody>;

const Name = z.string().max(200);
const Choice = z.record(Name, z.string().max(40));
/** The person's choices, in the shape tools/migrator reads (internal/mapping). */
export const ImportMappingBody = z.object({
  sheets: z.array(z.object({
    file: z.string().max(40),
    sheet: z.string().max(100).optional(),
    kind: z.enum(["", "items", "members", "tables"]),
    headerRow: z.number().int().min(1).max(50),
    columns: z.record(z.string().max(20), z.number().int().min(0).max(499)),
    branch: z.string().max(20).optional(),
  })).max(20).optional(),
  branches: Choice.optional(),
  payments: Choice.optional(),
  modifiers: z.record(Name, z.object({
    min: z.number().int().min(0).max(10),
    max: z.number().int().min(1).max(20),
    options: z.array(z.object({ name: z.string().trim().min(1).max(60), price: z.string().regex(/^\d{1,6}(\.\d{1,2})?$/) })).max(50),
  })).optional(),
});
export type ImportMapping = z.infer<typeof ImportMappingBody>;

export const ImportStepBody = z.discriminatedUnion("step", [
  z.object({ step: z.literal("inspect") }),
  z.object({ step: z.literal("check") }),
  z.object({ step: z.literal("apply"), entity: z.enum(IMPORT_ENTITIES) }),
]);
export type ImportStepBody = z.infer<typeof ImportStepBody>;

export const ApproveImportBody = z.object({ checkedAt: z.iso.datetime({ offset: true }), members: z.boolean() });
export type ApproveImportBody = z.infer<typeof ApproveImportBody>;

export interface EntityCount { created: number; updated: number; unchanged: number; keptEdits: number; rejected: number }
export type Counts = Partial<Record<ImportEntity, EntityCount>>;

export interface ImportPreview {
  rows: number;
  counts: Counts;
  errors: number;
  warnings: number;
  problems: ImportProblem[];
  missing: { branches: string[] | null; payments: string[] | null; modifiers: string[] | null };
  membersWithoutConsent: number;
}

export interface EntityState {
  status: "staged" | "applied";
  rows: number;
  result?: { created: number; updated: number; unchanged: number; kept_edits: number; rejected: number; rejects: Array<{ key: string; reason: string }> };
}

export interface ShopImport {
  id: string;
  source: ImportSource;
  status: "draft" | "checked" | "done" | "cancelled";
  createdAt: string;
  /** Only the person who started an import works on it. */
  mine: boolean;
  by: string;
  files: Array<{ name: string; label: string }>;
  mapping: ImportMapping;
  preview: ImportPreview | null;
  checkedAt: string | null;
  askedAt: string | null;
  approved: boolean;
  membersApproved: boolean;
  entities: Partial<Record<ImportEntity, EntityState>>;
  /** A step is running, perhaps started from another tab. */
  busy: boolean;
}

export interface Branch { code: string; name: string }
export interface ShopImports {
  shopName: string;
  accessUntil: string;
  branches: Branch[];
  imports: ShopImport[];
}

/** One table found in an uploaded file, with a guess of what it holds. */
export interface FoundSheet extends SheetChoice { headers: string[]; samples: string[][] }

/** The first rows of each kind as they will be brought in; phones are masked. */
export type ImportSamples = Record<ImportEntity, Array<Array<string | number | null>>>;

export interface OwnerImport {
  id: string;
  source: ImportSource;
  status: "checked" | "done";
  by: string;
  askedAt: string;
  checkedAt: string;
  counts: Counts | null;
  errors: number | null;
  membersWithoutConsent: number | null;
  approved: boolean;
  membersApproved: boolean;
  entities: Partial<Record<ImportEntity, EntityState>>;
}
