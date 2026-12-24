import { readFileSync } from 'node:fs';
import { deflateRawSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { parseCsv, readSheets, SheetError } from './index';

/** A zip as small as one gets: no checksums, which the reader does not look at. */
function zip(files: Record<string, string>): Uint8Array {
  const parts: Buffer[] = [];
  const list: Buffer[] = [];
  let at = 0;
  for (const [name, text] of Object.entries(files)) {
    const data = deflateRawSync(Buffer.from(text));
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(8, 8);
    local.writeUInt16LE(name.length, 26);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt16LE(8, 10);
    entry.writeUInt32LE(data.length, 20);
    entry.writeUInt16LE(name.length, 28);
    entry.writeUInt32LE(at, 42);
    parts.push(local, Buffer.from(name), data);
    list.push(entry, Buffer.from(name));
    at += 30 + name.length + data.length;
  }
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(at, 16);
  return new Uint8Array(Buffer.concat([...parts, ...list, end]));
}
const book = (sheet: string, shared = '') => zip({
  'xl/workbook.xml': '<workbook><sheets><sheet name="Transactions &amp; more" sheetId="1" r:id="rId1"/></sheets></workbook>',
  'xl/_rels/workbook.xml.rels': '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>',
  'xl/sharedStrings.xml': `<sst>${shared}</sst>`,
  'xl/worksheets/sheet1.xml': `<worksheet><sheetData>${sheet}</sheetData></worksheet>`,
});

describe('csv', () => {
  it('reads quotes, line breaks inside a cell and empty cells', () => {
    expect(parseCsv('a,"b, ""c""\nd",\r\n1,,3')).toEqual([['a', 'b, "c"\nd', ''], ['1', '', '3']]);
  });
  it('finds the separator', () => expect(parseCsv('a;b\n1,5;2')).toEqual([['a', 'b'], ['1,5', '2']]));
  it('reads Thai saved by Excel, with or without a mark', async () => {
    expect((await readSheets(new Uint8Array([0xc2, 0xcd, 0xb4, 0x2c, 0x31])))[0]!.rows).toEqual([['ยอด', '1']]);
    expect((await readSheets(new TextEncoder().encode('\uFEFFยอด,1')))[0]!.rows).toEqual([['ยอด', '1']]);
  });
});

describe('xlsx', () => {
  it('reads shared, inline and number cells where they belong', async () => {
    const [sheet] = await readSheets(book(
      '<row r="2"><c r="A2" t="s"><v>1</v></c><c r="C2"><v>120.5</v></c><c r="D2" t="inlineStr"><is><t>x &lt; y</t></is></c><c r="E2"/></row>',
      '<si/><si><r><t>ยอด</t></r><r><t xml:space="preserve"> ขาย</t></r><rPh><t>no</t></rPh></si>'));
    expect(sheet).toEqual({ name: 'Transactions & more', rows: [[], ['ยอด ขาย', '', '120.5', 'x < y', '']] });
  });
  it('reads a real file written by another program', async () => {
    const sheets = await readSheets(new Uint8Array(readFileSync(new URL('../../../../apps/web/public/menu-template.xlsx', import.meta.url))));
    expect(sheets.flatMap((s) => s.rows).flat().length).toBeGreaterThan(5);
  });
  it('says what is wrong with a file it cannot read', async () => {
    const whole = book('<row r="1"><c r="A1"><v>1</v></c></row>');
    for (const bad of [new Uint8Array(), whole.slice(0, 200), new Uint8Array([0xd0, 0xcf, 0x11]), new TextEncoder().encode('%PDF-1.7'),
      new TextEncoder().encode('<html><table>'), zip({ 'word/document.xml': '<w/>' })]) await expect(readSheets(bad)).rejects.toThrow(SheetError);
  });
  it('stops at a file that unpacks to far more than it is', async () => {
    await expect(readSheets(book(`<row r="1">${' '.repeat(81 * 1024 * 1024)}</row>`))).rejects.toThrow(/ใหญ่เกินไป/);
  });
  it('and at a row number far away', async () => {
    await expect(readSheets(book('<row r="900000000"><c r="A1"><v>1</v></c></row>'))).rejects.toThrow(/แถว/);
  });
});
