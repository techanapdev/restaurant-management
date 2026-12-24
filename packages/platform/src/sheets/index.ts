/**
 * Reads the rows of a CSV or .xlsx file, in the browser: the file itself never leaves the device.
 * Text only: no formulas, styles or links are followed, and sizes are capped (a small .xlsx can unpack to gigabytes).
 */
export interface Sheet { name: string; rows: string[][] }

export const SHEET_MAX_BYTES = 10 * 1024 * 1024;
const MAX_UNPACKED = 80 * 1024 * 1024;
const MAX_ROWS = 20_000;
const MAX_COLUMNS = 200;
const MAX_SHEETS = 20;

/** Its message is for the person who chose the file. */
export class SheetError extends Error {}

export async function readSheets(bytes: Uint8Array): Promise<Sheet[]> {
  if (bytes.length === 0) throw new SheetError('ไฟล์ว่าง');
  if (bytes.length > SHEET_MAX_BYTES) throw new SheetError('ไฟล์ใหญ่เกิน 10 MB');
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) return readXlsx(bytes);
  if (bytes[0] === 0xd0 && bytes[1] === 0xcf) throw new SheetError('ไฟล์ Excel แบบเก่าหรือมีรหัสผ่าน เปิดใน Excel แล้วบันทึกเป็น .xlsx ก่อน');
  if (bytes[0] === 0x25 && bytes[1] === 0x50) throw new SheetError('ไฟล์ PDF อ่านไม่ได้ ดาวน์โหลดเป็น Excel หรือ CSV แทน');
  const text = decode(bytes);
  if (/^\s*<(?:!doctype|html|table|\?xml)/i.test(text)) throw new SheetError('ไฟล์นี้ไม่ใช่ CSV หรือ .xlsx เปิดใน Excel แล้วบันทึกเป็น .xlsx ก่อน');
  return [{ name: '', rows: parseCsv(text) }];
}

/** UTF-8 or UTF-16 with a mark, else UTF-8, else the Thai Windows code page Excel saves CSV in. */
function decode(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-874').decode(bytes);
  }
}

export function parseCsv(text: string): string[][] {
  const first = text.slice(0, 5000);
  const separator = [',', ';', '\t'].map((s) => [s, first.split(s).length] as const).reduce((a, b) => (b[1] > a[1] ? b : a))[0];
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  const endCell = () => { if (row.length < MAX_COLUMNS) row.push(cell.trim()); cell = ''; };
  const endRow = () => {
    endCell();
    if (rows.push(row) > MAX_ROWS) throw new SheetError(`ไฟล์ยาวเกิน ${MAX_ROWS.toLocaleString('en')} แถว แบ่งเป็นช่วงวันที่สั้นลง`);
    row = [];
  };
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') { cell += '"'; i++; }
      else quoted = false;
    } else if (c === '"' && cell.trim() === '') { quoted = true; cell = ''; }
    else if (c === separator) endCell();
    else if (c === '\n') endRow();
    else if (c !== '\r') cell += c;
  }
  if (cell !== '' || row.length > 0) endRow();
  return rows;
}

// .xlsx: a zip of XML --------------------------------------------------------------------------------------------------

async function readXlsx(bytes: Uint8Array): Promise<Sheet[]> {
  const zip = openZip(bytes);
  const workbook = await zip('xl/workbook.xml');
  if (workbook === null) throw new SheetError('ไฟล์นี้ไม่ใช่ Excel (.xlsx)');
  const targets = new Map([...((await zip('xl/_rels/workbook.xml.rels')) ?? '').matchAll(/<Relationship\b[^>]*>/g)]
    .map(([tag]) => [attribute(tag, 'Id') ?? '', attribute(tag, 'Target') ?? '']));
  const shared = [...((await zip('xl/sharedStrings.xml')) ?? '').matchAll(/<(?:\w+:)?si\b[^>]*?(?:\/>|>([\s\S]*?)<\/(?:\w+:)?si>)/g)].map((m) => texts(m[1] ?? ''));
  const sheets: Sheet[] = [];
  for (const [tag] of [...workbook.matchAll(/<(?:\w+:)?sheet\b[^>]*>/g)].slice(0, MAX_SHEETS)) {
    const target = targets.get(attribute(tag, 'r:id') ?? '') ?? '';
    const xml = target && (await zip(target.startsWith('/') ? target.slice(1) : `xl/${target}`));
    if (xml) sheets.push({ name: attribute(tag, 'name') ?? '', rows: sheetRows(xml, shared) });
  }
  if (sheets.length === 0) throw new SheetError('ไม่พบตารางในไฟล์ Excel นี้');
  return sheets;
}

function sheetRows(xml: string, shared: readonly string[]): string[][] {
  const rows: string[][] = [];
  for (const m of xml.matchAll(/<(?:\w+:)?row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?row>)/g)) {
    const at = Number(attribute(m[1]!, 'r') ?? rows.length + 1) - 1;
    if (at >= MAX_ROWS) throw new SheetError(`ไฟล์ยาวเกิน ${MAX_ROWS.toLocaleString('en')} แถว แบ่งเป็นช่วงวันที่สั้นลง`);
    while (rows.length <= at) rows.push([]);
    const row = rows[at]!;
    for (const c of (m[2] ?? '').matchAll(/<(?:\w+:)?c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?c>)/g)) {
      const col = column(attribute(c[1]!, 'r')) ?? row.length;
      if (col >= MAX_COLUMNS) continue;
      while (row.length <= col) row.push('');
      const type = attribute(c[1]!, 't');
      const value = /<(?:\w+:)?v\b[^>]*>([\s\S]*?)<\/(?:\w+:)?v>/.exec(c[2] ?? '')?.[1];
      row[col] = (type === 's' ? shared[Number(value)] ?? '' : type === 'inlineStr' ? texts(c[2] ?? '') : unescapeXml(value ?? '')).trim();
    }
  }
  return rows;
}

const attribute = (tag: string, name: string) => {
  const m = new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`).exec(tag);
  return m ? unescapeXml(m[1] ?? m[2] ?? '') : null;
};
/** The words of a cell; how to pronounce them (rPh) is left out. */
const texts = (xml: string) =>
  [...xml.replace(/<(?:\w+:)?rPh\b[\s\S]*?<\/(?:\w+:)?rPh>/g, '').matchAll(/<(?:\w+:)?t\b[^>]*?(?:\/>|>([\s\S]*?)<\/(?:\w+:)?t>)/g)].map((m) => unescapeXml(m[1] ?? '')).join('');
const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const unescapeXml = (s: string) =>
  s.replace(/&(?:#(\d{1,7})|#x([0-9a-f]{1,6})|(amp|lt|gt|quot|apos));/gi, (whole, dec, hex, name) => {
    if (name) return NAMED[(name as string).toLowerCase()]!;
    const code = dec ? Number(dec) : parseInt(hex as string, 16);
    return code <= 0x10ffff ? String.fromCodePoint(code) : whole;
  });
/** "AB12" is column 27. */
function column(ref: string | null): number | null {
  const letters = /^[A-Z]{1,3}/.exec(ref ?? '')?.[0];
  return letters ? [...letters].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1 : null;
}

/** The files of a zip by name, unpacked when asked for. All of them together stay under MAX_UNPACKED. */
function openZip(bytes: Uint8Array): (name: string) => Promise<string | null> {
  const broken = () => new SheetError('ไฟล์ Excel เสียหรือโหลดมาไม่ครบ ลองดาวน์โหลดใหม่');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const files = new Map<string, { method: number; size: number; at: number }>();
  try {
    let end = bytes.length - 22;
    while (end >= 0 && end > bytes.length - 66_000 && view.getUint32(end, true) !== 0x06054b50) end--;
    let at = view.getUint32(end + 16, true);
    for (let n = view.getUint16(end + 10, true); n > 0; n--) {
      if (view.getUint32(at, true) !== 0x02014b50) throw broken();
      const [nameLength, extra, comment] = [view.getUint16(at + 28, true), view.getUint16(at + 30, true), view.getUint16(at + 32, true)];
      files.set(new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + nameLength)),
        { method: view.getUint16(at + 10, true), size: view.getUint32(at + 20, true), at: view.getUint32(at + 42, true) });
      at += 46 + nameLength + extra + comment;
    }
  } catch {
    throw broken();
  }
  let left = MAX_UNPACKED;
  return async (name) => {
    const file = files.get(name);
    if (!file) return null;
    const chunks: Uint8Array[] = [];
    try {
      const start = file.at + 30 + view.getUint16(file.at + 26, true) + view.getUint16(file.at + 28, true);
      const packed = new Blob([bytes.slice(start, start + file.size)]).stream();
      const reader = (file.method === 0 ? packed : packed.pipeThrough(new DecompressionStream('deflate-raw'))).getReader();
      for (let r = await reader.read(); !r.done; r = await reader.read()) {
        left -= r.value.length;
        if (left < 0) {
          await reader.cancel();
          throw new SheetError('ไฟล์ Excel ใหญ่เกินไป แบ่งเป็นช่วงวันที่สั้นลง');
        }
        chunks.push(r.value);
      }
    } catch (err) {
      throw err instanceof SheetError ? err : broken();
    }
    return new Blob(chunks as BlobPart[]).text();
  };
}
