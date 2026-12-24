export type PrintKind = 'kitchen' | 'receipt';

/** A slip staff should know about (public.print_alerts). Names and times only, never what is on it. */
export interface PrintAlert {
  id: string;
  kind: PrintKind;
  /** failed: gave up. stuck: still waiting. moved: came out of (or waits at) the backup printer. */
  state: 'failed' | 'stuck' | 'moved';
  /** The printer the slip was meant for. */
  printer: string;
  /** Key of the printer it is on now, and its paper. */
  printerKey: string | null;
  width: number;
  movedTo: string | null;
  /** "โต๊ะ T1", or "กลับบ้าน #1A2B". */
  where: string | null;
  createdAt: string;
}

export interface PrintAlertPrinter { key: string; name: string; width: number }

export interface MovedSlips { printer: string; movedTo: string; ids: string[]; places: string[] }

const SLIP: Record<PrintKind, string> = { kitchen: 'ใบครัว', receipt: 'ใบเสร็จ' };
export const slipName = (kind: PrintKind): string => SLIP[kind];

/** Slips that need someone now, and one line per pair of printers for those the backup took. */
export function groupPrintAlerts(items: readonly PrintAlert[]): { problems: PrintAlert[]; moved: MovedSlips[] } {
  const moved = new Map<string, MovedSlips>();
  const problems: PrintAlert[] = [];
  for (const item of items) {
    if (item.state !== 'moved') {
      problems.push(item);
      continue;
    }
    const movedTo = item.movedTo ?? '';
    const key = `${item.printer}|${movedTo}`;
    const group = moved.get(key) ?? { printer: item.printer, movedTo, ids: [], places: [] };
    group.ids.push(item.id);
    if (item.where && !group.places.includes(item.where)) group.places.push(item.where);
    moved.set(key, group);
  }
  return { problems, moved: [...moved.values()] };
}

/**
 * What a screen reader hears. It names slips but no waiting times, so the
 * text (and the announcement) changes only when the slips do.
 */
export function printAlertAnnouncement(items: readonly PrintAlert[]): string {
  const { problems, moved } = groupPrintAlerts(items);
  return [
    ...problems.map((p) => `${slipName(p.kind)}พิมพ์ไม่ออก ${[p.where, p.movedTo ?? p.printer].filter(Boolean).join(' ')}`),
    ...moved.map((m) => `${m.printer} พิมพ์ไม่ออก ใบออกที่ ${m.movedTo} แทน`),
  ].join(', ');
}

/** How long a slip has waited: "ไม่ถึง 1 นาที", "5 นาที", "2 ชม. 5 นาที". */
export function waitedLabel(sinceIso: string, now: number): string {
  const minutes = Math.floor((now - new Date(sinceIso).getTime()) / 60_000);
  if (minutes < 1) return 'ไม่ถึง 1 นาที';
  if (minutes < 60) return `${minutes} นาที`;
  return `${Math.floor(minutes / 60)} ชม.${minutes % 60 ? ` ${minutes % 60} นาที` : ''}`;
}

/** Has someone waited so long that staff must be told louder? */
export const isLongWait = (sinceIso: string, now: number, afterMs = 60_000): boolean => now - new Date(sinceIso).getTime() >= afterMs;

/** Other printers this slip can go to. Receipts are already laid out, so not to narrower paper. */
export const otherPrinters = (item: PrintAlert, printers: readonly PrintAlertPrinter[]): PrintAlertPrinter[] =>
  printers.filter((p) => p.key !== item.printerKey && (item.kind === 'kitchen' || p.width >= item.width));

interface PrinterDevice { host: string; port: number; width: number }

/** Why `backup` can't stand in for `primary` (mirrors app.backup_printer), or null when it can. */
export function backupProblem(kind: PrintKind, primary: PrinterDevice, backup: PrinterDevice | null): string | null {
  if (!backup) return 'ยังไม่ได้ตั้ง IP';
  if (backup.host.toLowerCase() === primary.host.toLowerCase() && backup.port === primary.port) return 'เป็นเครื่องเดียวกัน';
  if (kind === 'receipt' && backup.width < primary.width) return 'กระดาษแคบกว่า';
  return null;
}
