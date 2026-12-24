// Bringing a shop's data in from its previous POS: what the import screen offers and says.
// Reading and checking files is done by tools/migrator (Go); no such rule is repeated here.

export type ImportSource = 'template-v1' | 'loyverse' | 'mapped-v1';
export const IMPORT_SOURCES = ['template-v1', 'loyverse', 'mapped-v1'] as const satisfies readonly ImportSource[];

/** In the order they are brought in: later ones refer to earlier ones. */
export const IMPORT_ENTITIES = ['categories', 'modifiers', 'items', 'tables', 'members', 'sales'] as const;
export type ImportEntity = (typeof IMPORT_ENTITIES)[number];
export const ENTITY_LABEL: Record<ImportEntity, string> = {
  categories: 'หมวดเมนู', modifiers: 'ตัวเลือกเสริม', items: 'เมนู', tables: 'โต๊ะ', members: 'สมาชิก', sales: 'ประวัติการขาย',
};

export const IMPORT_BUCKET = 'shop-imports';
/** The bucket and the worker enforce this too. */
export const IMPORT_FILE_BYTES = 20 * 1024 * 1024;
const TYPES = { csv: 'text/csv', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' } as const;
export type ImportFileType = keyof typeof TYPES;

/** Files each source takes. `name` is what the worker looks for; Loyverse exports one file per kind of data. */
export const IMPORT_SLOTS: Record<ImportSource, ReadonlyArray<{ name: string; label: string; types: readonly ImportFileType[] }>> = {
  'template-v1': [{ name: 'book', label: 'ไฟล์เทมเพลตที่กรอกแล้ว', types: ['xlsx'] }],
  loyverse: [
    { name: 'items', label: 'เมนู (Items)', types: ['csv'] },
    { name: 'customers', label: 'ลูกค้า (Customers)', types: ['csv'] },
    { name: 'receipts', label: 'บิล (Receipts)', types: ['csv'] },
    { name: 'receipts_by_item', label: 'รายการในบิล (Receipts by item)', types: ['csv'] },
  ],
  'mapped-v1': [
    { name: 'file_1', label: 'ไฟล์ที่ 1', types: ['csv', 'xlsx'] },
    { name: 'file_2', label: 'ไฟล์ที่ 2 (ถ้ามี)', types: ['csv', 'xlsx'] },
    { name: 'file_3', label: 'ไฟล์ที่ 3 (ถ้ามี)', types: ['csv', 'xlsx'] },
  ],
};

export type PickedFile = { ok: true; type: ImportFileType; contentType: string } | { ok: false; reason: string };

/** A first look at a picked file. The worker opens it and checks what is really inside. */
export function checkImportFile(file: { name: string; size: number }, types: readonly ImportFileType[]): PickedFile {
  const type = /\.([a-z]+)$/i.exec(file.name)?.[1]?.toLowerCase();
  const wanted = types.map((t) => `.${t}`).join(' หรือ ');
  if (type === 'xls') return { ok: false, reason: 'ไฟล์ .xls เป็นแบบเก่า เปิดใน Excel แล้วบันทึกเป็น .xlsx' };
  if (!types.includes(type as ImportFileType)) return { ok: false, reason: `ใช้ไฟล์ ${wanted} เท่านั้น` };
  if (file.size === 0) return { ok: false, reason: 'ไฟล์ว่าง' };
  if (file.size > IMPORT_FILE_BYTES) return { ok: false, reason: 'ไฟล์ใหญ่เกิน 20 MB' };
  return { ok: true, type: type as ImportFileType, contentType: TYPES[type as ImportFileType] };
}

export type SheetKind = 'items' | 'members' | 'tables';
export const SHEET_KIND_LABEL: Record<SheetKind, string> = { items: 'เมนู', members: 'สมาชิก', tables: 'โต๊ะ' };
/** Columns a person can point at, per kind. The worker refuses a sheet without the required ones. */
export const SHEET_FIELDS: Record<SheetKind, ReadonlyArray<{ key: string; label: string; required?: boolean }>> = {
  items: [
    { key: 'name', label: 'ชื่อเมนู', required: true }, { key: 'price', label: 'ราคา', required: true },
    { key: 'category', label: 'หมวด' }, { key: 'key', label: 'รหัสเมนู' }, { key: 'sku', label: 'SKU / บาร์โค้ด' },
    { key: 'description', label: 'คำอธิบาย' }, { key: 'available', label: 'ขายอยู่ (Y/N)' },
    { key: 'options', label: 'ตัวเลือก' },
  ],
  members: [
    { key: 'phone', label: 'เบอร์โทร', required: true }, { key: 'name', label: 'ชื่อ' }, { key: 'points', label: 'แต้มคงเหลือ' },
    { key: 'key', label: 'รหัสสมาชิก' }, { key: 'consent_at', label: 'วันที่ยินยอมรับข่าวสาร' },
  ],
  tables: [
    { key: 'label', label: 'ชื่อโต๊ะ', required: true }, { key: 'branch', label: 'สาขา' }, { key: 'zone', label: 'โซน' },
    { key: 'seats', label: 'จำนวนที่นั่ง' }, { key: 'key', label: 'รหัสโต๊ะ' },
  ],
};

export interface SheetChoice {
  file: string;
  sheet?: string;
  /** '' leaves the sheet out. */
  kind: SheetKind | '';
  headerRow: number;
  columns: Record<string, number>;
  /** Tables without a branch column: the branch they are at. */
  branch?: string;
}

/** What still has to be chosen before the file can be checked, or null. */
export function sheetsProblem(sheets: readonly SheetChoice[]): string | null {
  const used = sheets.filter((s) => s.kind !== '');
  if (used.length === 0) return 'เลือกอย่างน้อยหนึ่งตารางว่าเป็นข้อมูลอะไร';
  for (const s of used) {
    const kind = s.kind as SheetKind;
    const missing = SHEET_FIELDS[kind].filter((f) => f.required && s.columns[f.key] === undefined);
    if (missing.length > 0) return `${SHEET_KIND_LABEL[kind]}: เลือกคอลัมน์ ${missing.map((f) => f.label).join(' และ ')}`;
    if (kind === 'tables' && s.columns.branch === undefined && !s.branch) return 'โต๊ะ: เลือกคอลัมน์สาขา หรือสาขาที่โต๊ะอยู่';
  }
  return null;
}

const plain = (s: string) => s.toLowerCase().replace(/^(ร้าน|สาขา)/, '').replace(/[\s()\-_.]/g, '');

/** Our branch for a name in the file, when it plainly is the same one. */
export function guessBranch(name: string, branches: ReadonlyArray<{ code: string; name: string }>): string {
  const n = plain(name);
  const same = branches.filter((b) => plain(b.name) === n || b.code.toLowerCase() === name.trim().toLowerCase());
  return same.length === 1 ? same[0]!.code : '';
}

export type ImportStage = 'files' | 'match' | 'check' | 'choose' | 'review' | 'waiting' | 'ready' | 'importing' | 'finished';

/** Where an open import is, from what the database says. */
export function importStage(i: {
  source: ImportSource;
  status: 'draft' | 'checked' | 'done' | 'cancelled';
  files: readonly unknown[];
  sheets: number;
  missingBranches: number;
  asked: boolean;
  approved: boolean;
  membersApproved: boolean;
  entities: Partial<Record<ImportEntity, { status: 'staged' | 'applied'; rows: number }>>;
}): ImportStage {
  if (i.status === 'done' || i.status === 'cancelled') return 'finished';
  if (i.files.length === 0) return 'files';
  if (i.status === 'draft') {
    if (i.source === 'mapped-v1' && i.sheets === 0) return 'match';
    return i.missingBranches > 0 ? 'choose' : 'check';
  }
  if (!i.approved) return i.asked ? 'waiting' : 'review';
  if (!Object.values(i.entities).some((e) => e.status === 'applied')) return 'ready';
  return remaining(i.entities, i.membersApproved).length > 0 ? 'importing' : 'finished';
}

/** What is still to bring in, in order. Empty kinds are skipped, and members wait for their own approval. */
export const remaining = (
  entities: Partial<Record<ImportEntity, { status: 'staged' | 'applied'; rows: number }>>,
  membersApproved: boolean,
): ImportEntity[] =>
  IMPORT_ENTITIES.filter((e) => entities[e]?.status === 'staged' && entities[e].rows > 0 && (e !== 'members' || membersApproved));

export interface ImportProblem {
  level: 'error' | 'warning';
  entity: string;
  file?: string;
  row?: number;
  key?: string;
  reason: string;
}

/** Keys made up from the row ("name:เครื่องดื่ม/ชาเย็น", "cat:…") read as what they stand for. */
export const readableKey = (key: string) => key.replace(/^(name|table|cat|mod):/, '').replace(/#[0-9a-f]{8}(?=\/|$)/, '');

// A cell starting with one of these runs as a formula in Excel or Sheets.
const cell = (v: string) => `"${(/^[=+\-@\t\r]/.test(v) ? `'${v}` : v).replaceAll('"', '""')}"`;

/** The problem list as a CSV Excel opens in Thai, to fix the source file by. */
export const problemsCsv = (problems: readonly ImportProblem[], fileLabel: (f: string) => string) =>
  '\uFEFF' + [['ระดับ', 'ข้อมูล', 'ไฟล์', 'แถว', 'รหัส', 'ปัญหา'], ...problems.map((p) => [
    p.level === 'error' ? 'ไม่นำเข้า' : 'ควรตรวจ', ENTITY_LABEL[p.entity as ImportEntity] ?? p.entity,
    p.file ? fileLabel(p.file) : '', p.row ? String(p.row) : '', readableKey(p.key ?? ''), p.reason,
  ])].map((r) => r.map(cell).join(',')).join('\r\n');

export interface ModifierOption { name: string; price: string }

/** Options typed one per line, "ชื่อ, ราคาเพิ่ม"; no price means no extra charge. */
export function parseOptions(text: string): { ok: true; options: ModifierOption[] } | { ok: false; line: number } {
  const options: ModifierOption[] = [];
  for (const [i, raw] of text.split('\n').entries()) {
    const line = raw.trim();
    if (!line) continue;
    const at = line.lastIndexOf(',');
    const name = (at < 0 ? line : line.slice(0, at)).trim();
    const price = at < 0 ? '0' : line.slice(at + 1).trim();
    if (!name || name.length > 60 || !/^\d{1,6}(\.\d{1,2})?$/.test(price)) return { ok: false, line: i + 1 };
    options.push({ name, price });
  }
  return { ok: true, options };
}

export const optionsText = (options: readonly ModifierOption[]) => options.map((o) => `${o.name}, ${o.price}`).join('\n');
