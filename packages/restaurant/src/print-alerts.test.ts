import { describe, expect, it } from 'vitest';
import { backupProblem, groupPrintAlerts, isLongWait, otherPrinters, printAlertAnnouncement, waitedLabel, type PrintAlert } from './print-alerts';

const slip = (over: Partial<PrintAlert> = {}): PrintAlert => ({
  id: 'a', kind: 'kitchen', state: 'failed', printer: 'ครัวร้อน', printerKey: 'hot', width: 80, movedTo: null,
  where: 'โต๊ะ T1', createdAt: '2026-12-22T05:00:00Z', ...over,
});

describe('groupPrintAlerts', () => {
  it('keeps problems one by one and sums up moved slips per printer', () => {
    const { problems, moved } = groupPrintAlerts([
      slip(), slip({ id: 'b', state: 'stuck', movedTo: 'บาร์' }),
      slip({ id: 'c', state: 'moved', movedTo: 'บาร์' }), slip({ id: 'd', state: 'moved', movedTo: 'บาร์', where: 'โต๊ะ T2' }),
      slip({ id: 'e', state: 'moved', movedTo: 'บาร์' }),
    ]);
    expect(problems.map((p) => p.id)).toEqual(['a', 'b']);
    expect(moved).toEqual([{ printer: 'ครัวร้อน', movedTo: 'บาร์', ids: ['c', 'd', 'e'], places: ['โต๊ะ T1', 'โต๊ะ T2'] }]);
  });
});

describe('printAlertAnnouncement', () => {
  it('names the slip, the table and the printer it is stuck on', () => {
    expect(printAlertAnnouncement([slip({ movedTo: 'บาร์' })])).toBe('ใบครัวพิมพ์ไม่ออก โต๊ะ T1 บาร์');
  });
  it('is the same text when another slip joins a moved group', () => {
    const one = [slip({ state: 'moved', movedTo: 'บาร์' })];
    expect(printAlertAnnouncement([...one, slip({ id: 'b', state: 'moved', movedTo: 'บาร์' })])).toBe(printAlertAnnouncement(one));
    expect(printAlertAnnouncement([])).toBe('');
  });
});

describe('waitedLabel', () => {
  it.each([[40, 'ไม่ถึง 1 นาที'], [5 * 60, '5 นาที'], [125 * 60, '2 ชม. 5 นาที'], [120 * 60, '2 ชม.']])('%i s', (s, label) => {
    expect(waitedLabel('2026-12-22T05:00:00Z', Date.parse('2026-12-22T05:00:00Z') + s * 1000)).toBe(label);
  });
});

describe('isLongWait', () => {
  it.each([[59, false], [60, true], [300, true]])('%i s', (s, long) => {
    expect(isLongWait('2026-12-22T05:00:00Z', Date.parse('2026-12-22T05:00:00Z') + s * 1000)).toBe(long);
  });
});

describe('choosing another printer', () => {
  const printers = [{ key: 'hot', name: 'ครัวร้อน', width: 80 }, { key: 'slim', name: 'ของหวาน', width: 58 }];
  it('leaves out the current printer, and narrower paper for receipts', () => {
    expect(otherPrinters(slip(), printers).map((p) => p.key)).toEqual(['slim']);
    expect(otherPrinters(slip({ kind: 'receipt', printerKey: 'receipt' }), printers).map((p) => p.key)).toEqual(['hot']);
  });
  it('says why a backup will not work', () => {
    const hot = { host: '192.168.1.50', port: 9100, width: 80 };
    expect(backupProblem('kitchen', hot, { ...hot, host: '192.168.1.51', width: 58 })).toBeNull();
    expect(backupProblem('receipt', hot, { ...hot, host: '192.168.1.51', width: 58 })).toBe('กระดาษแคบกว่า');
    expect(backupProblem('kitchen', hot, { ...hot })).toBe('เป็นเครื่องเดียวกัน');
    expect(backupProblem('kitchen', hot, null)).toBe('ยังไม่ได้ตั้ง IP');
  });
});
