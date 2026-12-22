import type { Ticket } from './kitchen';

export interface TicketHeader {
  orderRef: string;
  /** Table label, or "กลับบ้าน" for takeaway. */
  where: string;
  at: Date;
  note?: string | null;
}

/**
 * Plain-text kitchen ticket for a thermal printer. Width is in characters
 * (32 for 58mm paper, 48 for 80mm). Thai combining marks take no column, so
 * lengths are measured without them.
 */
export function formatKitchenTicket(ticket: Ticket, header: TicketHeader, width = 32): string {
  const rule = '-'.repeat(width);
  const time = header.at.toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Bangkok' });
  const lines = [
    center(ticket.station.name, width),
    rule,
    pad(header.where, `#${header.orderRef}`, width),
    pad('', time, width),
    rule,
  ];
  for (const item of ticket.items) {
    lines.push(`${String(item.qty).padStart(2)} x ${item.name}`);
    if (item.note) lines.push(`     * ${item.note}`);
  }
  if (header.note) lines.push(rule, `หมายเหตุ: ${header.note}`);
  lines.push(rule);
  return lines.join('\n');
}

/** Characters per line on a thermal printer (font A): 32 on 58 mm paper, 48 on 80 mm. */
export const paperColumns = (widthMm: number): number => (widthMm === 58 ? 32 : 48);

// Thai above/below vowels and tone marks do not advance the cursor.
const COMBINING = /[\u0E31\u0E34-\u0E3A\u0E47-\u0E4E]/g;
export const displayWidth = (s: string): number => s.replace(COMBINING, '').length;

/** Left and right text on one line of `width` columns. */
export function pad(left: string, right: string, width: number): string {
  const gap = Math.max(1, width - displayWidth(left) - displayWidth(right));
  return left + ' '.repeat(gap) + right;
}

export function center(s: string, width: number): string {
  const left = Math.max(0, Math.floor((width - displayWidth(s)) / 2));
  return ' '.repeat(left) + s;
}

/** Short human-readable order reference from a UUIDv7 (last 4 hex). */
export const orderRef = (orderId: string): string => orderId.replace(/-/g, '').slice(-4).toUpperCase();
