import { describe, expect, it } from 'vitest';
import { checkImportFile, guessBranch, importStage, optionsText, parseOptions, problemsCsv, remaining, readableKey, sheetsProblem, type SheetChoice } from './index';

describe('checkImportFile', () => {
  it('takes the types a source reads and nothing else', () => {
    expect(checkImportFile({ name: 'เมนู.CSV', size: 10 }, ['csv', 'xlsx'])).toEqual({ ok: true, type: 'csv', contentType: 'text/csv' });
    for (const [name, size] of [['a.xls', 1], ['a.exe', 1], ['csv', 1], ['a.csv', 0], ['a.csv', 21 * 1024 * 1024], ['a.xlsm', 1]] as const)
      expect(checkImportFile({ name, size }, ['csv', 'xlsx']).ok, name).toBe(false);
    expect(checkImportFile({ name: 'a.csv', size: 1 }, ['xlsx']).ok).toBe(false);
  });
});

describe('sheetsProblem', () => {
  const s = (x: Partial<SheetChoice>): SheetChoice => ({ file: '1.csv', kind: 'items', headerRow: 1, columns: {}, ...x });
  it('asks for what is missing', () => {
    expect(sheetsProblem([s({ kind: '' })])).toContain('อย่างน้อยหนึ่ง');
    expect(sheetsProblem([s({ columns: { name: 0 } })])).toBe('เมนู: เลือกคอลัมน์ ราคา');
    expect(sheetsProblem([s({ columns: { name: 0, price: 1 } })])).toBeNull();
    expect(sheetsProblem([s({ kind: 'tables', columns: { label: 0 } })])).toContain('สาขา');
    expect(sheetsProblem([s({ kind: 'tables', columns: { label: 0 }, branch: 'A' })])).toBeNull();
  });
});

it('guesses a branch only when it is plain', () => {
  const branches = [{ code: 'ARI', name: 'สาขาอารีย์' }, { code: 'SIAM', name: 'สยาม' }];
  expect(guessBranch('อารีย์', branches)).toBe('ARI');
  expect(guessBranch('siam', branches)).toBe('SIAM');
  expect(guessBranch('ทองหล่อ', branches)).toBe('');
  expect(guessBranch('สยาม', [...branches, { code: 'S2', name: 'สาขาสยาม' }])).toBe('');
});

describe('importStage', () => {
  const base = { source: 'mapped-v1', status: 'draft', files: [{}], sheets: 0, missingBranches: 0, asked: false, approved: false, membersApproved: false, entities: {} } as const;
  const staged = { items: { status: 'staged', rows: 3 }, members: { status: 'staged', rows: 2 }, sales: { status: 'staged', rows: 0 } } as const;
  it('follows the import along', () => {
    expect(importStage({ ...base, files: [] })).toBe('files');
    expect(importStage(base)).toBe('match');
    expect(importStage({ ...base, source: 'loyverse' })).toBe('check');
    expect(importStage({ ...base, sheets: 1, missingBranches: 1 })).toBe('choose');
    const checked = { ...base, status: 'checked', entities: staged } as const;
    expect(importStage(checked)).toBe('review');
    expect(importStage({ ...checked, asked: true })).toBe('waiting');
    expect(importStage({ ...checked, approved: true })).toBe('ready');
    const half = { ...checked, approved: true, membersApproved: true, entities: { ...staged, items: { status: 'applied', rows: 3 } } } as const;
    expect(importStage(half)).toBe('importing');
    expect(importStage({ ...half, membersApproved: false })).toBe('finished');
  });
  it('leaves out members until they are approved, and empty kinds', () => {
    expect(remaining(staged, false)).toEqual(['items']);
    expect(remaining(staged, true)).toEqual(['items', 'members']);
  });
});

it('writes problems without letting a cell run as a formula', () => {
  const csv = problemsCsv([{ level: 'error', entity: 'items', file: 'file_1.csv', row: 4, key: '=HYPERLINK("x")', reason: 'ราคา "ฟรี"' }], () => 'เมนู.csv');
  expect(csv).toContain(`"ไม่นำเข้า","เมนู","เมนู.csv","4","'=HYPERLINK(""x"")","ราคา ""ฟรี"""`);
});

it('reads modifier options typed one per line', () => {
  expect(parseOptions('ไข่ดาว, 10\n\nไม่เผ็ด\nพิเศษ, 12.50')).toEqual({ ok: true, options: [{ name: 'ไข่ดาว', price: '10' }, { name: 'ไม่เผ็ด', price: '0' }, { name: 'พิเศษ', price: '12.50' }] });
  expect(parseOptions('ไข่ดาว, 10\nชีส, ฟรี')).toEqual({ ok: false, line: 2 });
  expect(optionsText([{ name: 'ก', price: '5' }])).toBe('ก, 5');
});

it('reads made-up keys as what they stand for', () => {
  expect(readableKey('name:เครื่องดื่ม/ชาเย็น')).toBe('เครื่องดื่ม/ชาเย็น');
  expect(readableKey('mod:ความเผ็ด#1a2b3c4d/เผ็ดมาก')).toBe('ความเผ็ด/เผ็ดมาก');
});
