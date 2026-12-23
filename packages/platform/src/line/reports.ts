// The shop's LINE bot: checks LINE's webhook, reads what people typed, and
// writes the daily-close messages. Pure: no network, no database.

import { cardHeader, cut, line as text, type FlexMessage, type ShopLook } from './messages';

/** Whether LINE sent this webhook: Base64 HMAC-SHA256 of the raw body with the channel secret. */
export async function isLineWebhook(input: { secret: string | null; signature: string | null; body: string }): Promise<boolean> {
  if (!input.secret || !input.signature) return false;
  const enc = new TextEncoder();
  let mac: Uint8Array<ArrayBuffer>;
  try {
    mac = Uint8Array.from(atob(input.signature), (c) => c.charCodeAt(0));
  } catch {
    return false;
  }
  const key = await crypto.subtle.importKey('raw', enc.encode(input.secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
  return crypto.subtle.verify('HMAC', key, mac, enc.encode(input.body)); // constant time
}

export type BotEvent =
  | { kind: 'text'; chat: 'user' | 'group'; lineId: string; replyToken: string; text: string; mentioned: boolean }
  | { kind: 'joined'; lineId: string; replyToken: string }
  | { kind: 'left'; lineId: string };

const LINE_ID = /^[UCR][0-9a-f]{32}$/;
type Json = Record<string, unknown>;
const obj = (v: unknown): Json => (v && typeof v === 'object' ? (v as Json) : {});

/** The events the bot cares about. Anything else, or malformed, is dropped. */
export function botEvents(body: string): BotEvent[] {
  let events: unknown;
  try {
    events = obj(JSON.parse(body)).events;
  } catch {
    return [];
  }
  if (!Array.isArray(events)) return [];
  return events.slice(0, 100).flatMap((raw): BotEvent[] => {
    const e = obj(raw);
    const source = obj(e.source);
    // Groups and multi-person chats are treated alike.
    const lineId = source.groupId ?? source.roomId ?? source.userId;
    if (e.mode !== 'active' || typeof lineId !== 'string' || !LINE_ID.test(lineId)) return [];
    if (e.type === 'leave' || e.type === 'unfollow') return [{ kind: 'left', lineId }];
    const replyToken = e.replyToken;
    if (typeof replyToken !== 'string') return [];
    if (e.type === 'join') return [{ kind: 'joined', lineId, replyToken }];
    const message = obj(e.message);
    if (e.type !== 'message' || message.type !== 'text' || typeof message.text !== 'string') return [];
    const mentions = obj(message.mention).mentionees;
    const self = (Array.isArray(mentions) ? mentions : []).map(obj).find((m) => m.isSelf === true);
    let said = message.text;
    if (self && typeof self.index === 'number' && typeof self.length === 'number') {
      said = said.slice(0, self.index) + said.slice(self.index + self.length);
    }
    return [{ kind: 'text', chat: lineId.startsWith('U') ? 'user' : 'group', lineId, replyToken, text: said.trim(), mentioned: Boolean(self) }];
  });
}

export type BotCommand = { kind: 'link'; code: string } | { kind: 'today' | 'yesterday' | 'unclosed' | 'top' | 'help' };

const COMMANDS = new Map<string, Exclude<BotCommand['kind'], 'link'>>(Object.entries({
  ยอดวันนี้: 'today', สรุปวันนี้: 'today', ยอดเมื่อวาน: 'yesterday', สรุปเมื่อวาน: 'yesterday',
  ยังไม่ปิดยอด: 'unclosed', สาขาไหนยังไม่ปิดยอด: 'unclosed', สาขาไหนยังไม่ปิด: 'unclosed',
  เมนูขายดี: 'top', ขายดีวันนี้: 'top', คำสั่ง: 'help', ช่วยเหลือ: 'help',
} as const));

/** What a message asks of the bot, or null: ordinary talk, which it leaves alone. */
export function botCommand(said: string): BotCommand | null {
  const link = /^เชื่อม\s*([A-Za-z0-9]{8})$/.exec(said.trim());
  if (link) return { kind: 'link', code: link[1]!.toUpperCase() };
  const kind = COMMANDS.get(said.replace(/[\s?？]+/g, ''));
  return kind ? { kind } : null;
}

export interface TextMessage { type: 'text'; text: string; quickReply?: unknown }
export type BotMessage = FlexMessage | TextMessage;

/** What a chat can ask: all of it, or only who has closed when the owner keeps sales private. */
export type BotScope = 'sales' | 'status';
const SUGGESTED: Record<BotScope, string[]> = { sales: ['ยอดวันนี้', 'ยอดเมื่อวาน', 'ยังไม่ปิดยอด', 'เมนูขายดี'], status: ['ยังไม่ปิดยอด'] };
const quickReply = (scope: BotScope) => ({ items: SUGGESTED[scope].map((label) => ({ type: 'action', action: { type: 'message', label, text: label } })) });

export const botText = (value: string, suggest?: BotScope): TextMessage => ({ type: 'text', text: cut(value, 2000), ...(suggest && { quickReply: quickReply(suggest) }) });
export const helpText = (scope: BotScope) => `ถามได้เลย: ${SUGGESTED[scope].join(', ')}`;
export const NO_SALES_TEXT = 'แชทนี้ไม่ได้เปิดให้ดูยอดขาย เจ้าของร้านเปิดได้ที่หน้า “เชื่อม LINE”';

// ---------------------------------------------------------------------------
// The report
// ---------------------------------------------------------------------------

/** Amounts in baht, as the database gives them; all null when the chat may not see sales. */
export interface ReportBranch {
  name: string;
  closed: boolean;
  /** The branch whose close this message is about. */
  focus: boolean;
  sales: number | null;
  bills: number | null;
  discounts: number | null;
  voids: number | null;
  byMethod: Record<string, number> | null;
  /** Null when hidden for this chat or no drawer was used. */
  cashDifference: number | null;
}
export interface ReportData { date: string; showSales: boolean; showCash: boolean; branches: ReportBranch[] }

const baht = (v: number) => `฿${Number(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const thaiDate = (iso: string) =>
  new Intl.DateTimeFormat('th-TH', { day: 'numeric', month: 'short', year: '2-digit', timeZone: 'UTC' }).format(new Date(`${iso}T00:00:00Z`));
const METHODS: Array<[string, string]> = [['cash', 'เงินสด'], ['promptpay', 'พร้อมเพย์'], ['card', 'บัตร'], ['transfer', 'โอน'], ['other', 'อื่น ๆ']];
/** Rows shown before "and N more": keeps the message well under LINE's size limit. */
const MAX_ROWS = 25;

const row = (label: string, value: string, style: Json = {}) => ({
  type: 'box', layout: 'horizontal', spacing: 'md',
  contents: [text(label, { size: 'sm', color: '#57534e', flex: 3, ...style }), text(value, { size: 'sm', align: 'end', color: '#1c1917', flex: 2, ...style })],
});
const heading = (value: string) => text(value, { size: 'sm', weight: 'bold', color: '#1c1917', margin: 'lg' });

function details(b: ReportBranch) {
  const paid = b.byMethod ?? {};
  return [
    row('จำนวนบิล', String(b.bills ?? 0)),
    ...METHODS.filter(([key]) => Number(paid[key] ?? 0) !== 0).map(([key, label]) => row(label, baht(paid[key]!))),
    ...(Number(b.discounts) > 0 ? [row('ส่วนลด', baht(Number(b.discounts)))] : []),
    ...(Number(b.voids) > 0 ? [row('รายการที่ยกเลิก', String(b.voids))] : []),
    ...(b.cashDifference === null ? []
      : [row('เงินสดขาด/เกิน', Number(b.cashDifference) === 0 ? 'ตรง' : `${b.cashDifference < 0 ? 'ขาด' : 'เกิน'} ${baht(Math.abs(b.cashDifference))}`,
        Number(b.cashDifference) < 0 ? { color: '#b91c1c' } : {})]),
  ];
}

/** One day at the chat's branches: the one just closed (or all together), and those not closed yet. */
export function reportMessage(shop: ShopLook, data: ReportData, opts: { test?: boolean } = {}): FlexMessage {
  const day = thaiDate(data.date);
  const focus = data.branches.find((b) => b.focus) ?? (data.branches.length === 1 ? data.branches[0]! : null);
  const open = data.branches.filter((b) => !b.closed);
  const sum = (pick: (b: ReportBranch) => number | null) => data.branches.reduce((n, b) => n + Math.round(Number(pick(b)) * 100), 0) / 100;
  const title = `${opts.test ? 'ทดสอบ · ' : ''}${focus ? `${focus.closed ? 'ปิดยอดแล้ว' : 'ยังไม่ปิดยอด'} · ${focus.name}` : data.showSales ? 'สรุปยอดทุกสาขา' : 'สถานะปิดยอดทุกสาขา'}`;
  const sales = focus ? Number(focus.sales) : sum((b) => b.sales);
  const list = data.branches.slice(0, MAX_ROWS);
  const openNames = open.slice(0, MAX_ROWS).map((b) => b.name).join(', ') + (open.length > MAX_ROWS ? ` และอีก ${open.length - MAX_ROWS} สาขา` : '');

  const body = [
    ...cardHeader(shop),
    ...(data.showSales ? [
      text(title, { size: 'sm', color: '#57534e' }),
      text(baht(sales), { size: 'xxl', weight: 'bold', color: '#1c1917' }),
      text(`ยอดรับชำระวันที่ ${day}`, { size: 'xs', color: '#78716c' }),
    ] : [
      text(title, { size: 'lg', weight: 'bold', color: '#1c1917' }),
      text(`วันที่ ${day}`, { size: 'xs', color: '#78716c' }),
    ]),
    ...(!data.showSales ? [] : focus ? details(focus) : [
      row('จำนวนบิล', String(sum((b) => b.bills))),
      heading('แต่ละสาขา'),
      ...list.map((b) => row(`${b.name}${b.closed ? '' : ' (ยังไม่ปิด)'}`, baht(Number(b.sales)))),
      ...(data.branches.length > list.length ? [text(`และอีก ${data.branches.length - list.length} สาขา`, { size: 'xs', color: '#78716c' })] : []),
    ]),
    ...(data.branches.length > 1 || !focus ? [
      { type: 'separator', margin: 'lg' },
      open.length === 0
        ? text('ปิดยอดครบทุกสาขาแล้ว', { size: 'sm', color: '#15803d' })
        : text(`ยังไม่ปิดยอด ${open.length} สาขา: ${openNames}`, { size: 'sm', color: '#b45309' }),
    ] : []),
  ];
  return {
    type: 'flex',
    altText: cut(`${title}${data.showSales ? ` ${baht(sales)}` : ''} (${day})${open.length ? ` ยังไม่ปิด ${open.length} สาขา` : ''}`, 400),
    contents: { type: 'bubble', body: { type: 'box', layout: 'vertical', spacing: 'sm', contents: body } },
  };
}

/** Answer to "which branches haven't closed". */
export function unclosedText(data: ReportData): string {
  const open = data.branches.filter((b) => !b.closed);
  if (data.branches.length === 0) return 'ยังไม่มีสาขาในแชทนี้';
  if (open.length === 0) return 'วันนี้ปิดยอดครบทุกสาขาแล้ว';
  return [`วันนี้ยังไม่ปิดยอด ${open.length} สาขา`, ...open.map((b) => `• ${b.name}`)].join('\n');
}

export function topItemsText(items: Array<{ name: string; qty: number }>): string {
  if (items.length === 0) return 'วันนี้ยังไม่มีรายการขาย';
  return ['เมนูขายดีวันนี้', ...items.map((i, n) => `${n + 1}. ${i.name} (${i.qty})`)].join('\n');
}
