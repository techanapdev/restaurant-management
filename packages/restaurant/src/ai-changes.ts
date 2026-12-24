import type { LaidOut } from './table-layout';
import { baht, formatTHB } from './money';

/**
 * What an AI app wants to change in a shop, or changed, in words: one line per dish with the value
 * before and after. Money is in baht, as the database stores it.
 */
export type AiChangeKind = 'prices' | 'on_menu' | 'sold_out' | 'add_dishes' | 'promotion' | 'stop_promotion' | 'setup';
/** The room a setup would make. */
export type AiChangeRoom = LaidOut;

type Side = Record<string, unknown>;
export interface AiChangeRow { /** Only in a setup. */ type?: 'station' | 'dish' | 'options' | 'room'; name: string; branch?: string; before?: Side; after: Side }
export interface AiChangeLine { name: string; label: string; before: string | null; after: string }

const PRICES = [['price', 'หน้าร้าน'], ['takeaway_price', 'กลับบ้าน'], ['delivery_price', 'เดลิเวอรี']] as const;
const STATES: Record<string, string> = { available: 'มีขาย', today: 'หมดวันนี้', until_back: 'หมดจนกว่าจะเปิด' };
const money = (v: unknown) => (typeof v === 'number' ? formatTHB(baht(v)) : 'ตามราคาหน้าร้าน');
const day = (v: unknown) => new Date(String(v)).toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Bangkok' });

export function aiChangeTitle(kind: AiChangeKind, rows: readonly AiChangeRow[]): string {
  const dishes = `${new Set(rows.map((r) => r.name)).size} เมนู`;
  switch (kind) {
    case 'prices': return `เปลี่ยนราคา ${dishes}`;
    case 'on_menu': return rows.every((r) => r.after.active === false) ? `เอาออกจากเมนู ${dishes}` : rows.every((r) => r.after.active === true) ? `นำกลับเข้าเมนู ${dishes}` : `เปิดและปิดเมนู ${dishes}`;
    case 'sold_out': return rows.every((r) => r.after.state === 'available') ? `เปิดขายอีกครั้ง ${dishes}` : `ตั้งของหมด ${dishes}`;
    case 'add_dishes': return `เพิ่มเมนูใหม่ ${dishes}`;
    case 'promotion': return `ตั้งโปรโมชัน ${rows[0]?.name ?? ''}`.trim();
    case 'setup': return `ตั้งร้าน ${setupSummary(rows)}`;
    case 'stop_promotion': return `หยุดโปรโมชัน ${rows.length} รายการ`;
  }
}

/** The rooms in a setup, to draw. */
export const aiChangeRooms = (rows: readonly AiChangeRow[]) => rows.filter((r) => r.type === 'room').map((r) => ({ name: r.name, room: r.after as unknown as AiChangeRoom }));

function setupSummary(rows: readonly AiChangeRow[]): string {
  const count = (type: AiChangeRow['type']) => rows.filter((r) => r.type === type).length;
  const tables = aiChangeRooms(rows).reduce((n, r) => n + r.room.tables.length, 0);
  return ([[count('dish'), 'เมนู'], [count('station'), 'จุดครัว'], [count('options'), 'กลุ่มตัวเลือก'], [tables, 'โต๊ะ']] as const).filter(([n]) => n > 0).map(([n, unit]) => `${n} ${unit}`).join(' · ');
}

const newDish = (r: AiChangeRow): AiChangeLine => ({
  name: r.name, label: String(r.after.category), before: null,
  after: PRICES.filter(([k]) => k === 'price' || typeof r.after[k] === 'number').map(([k, label]) => (k === 'price' ? money(r.after[k]) : `${label} ${money(r.after[k])}`)).join(' · '),
});

function setupLine(r: AiChangeRow): AiChangeLine {
  switch (r.type) {
    case 'station': return { name: r.name, label: 'จุดครัว', before: null, after: r.branch ?? '' };
    case 'options': {
      const options = r.after.options as Array<{ name: string; price: number }>;
      const dishes = r.after.dishes as string[];
      return { name: r.name, label: `ตัวเลือกของ ${dishes.length} เมนู`, before: null, after: options.map((o) => (o.price > 0 ? `${o.name} +${money(o.price)}` : o.name)).join(', ') };
    }
    case 'room': {
      const { tables } = r.after as unknown as AiChangeRoom;
      return { name: r.name, label: r.branch ?? '', before: null, after: `${tables.length} โต๊ะ ${tables.reduce((n, t) => n + t.seats, 0)} ที่นั่ง` };
    }
    default: return newDish(r);
  }
}

/** The discount in one sentence, with its limits. */
function promotionLine(p: Side): string {
  return [
    p.kind === 'percent' ? `ลด ${p.value}%` : `ลด ${money(p.value)}`,
    typeof p.max_discount === 'number' && `ไม่เกิน ${money(p.max_discount)}`,
    typeof p.min_subtotal === 'number' && p.min_subtotal > 0 && `เมื่อสั่งครบ ${money(p.min_subtotal)}`,
    `โค้ด ${p.code}`,
    p.members_only === true && 'เฉพาะสมาชิก',
    p.starts_at != null && `เริ่ม ${day(p.starts_at)}`,
    p.ends_at != null ? `ถึง ${day(p.ends_at)}` : 'ไม่มีวันหมดอายุ',
    typeof p.usage_limit === 'number' ? `ใช้ได้รวม ${p.usage_limit} ครั้ง` : 'ไม่จำกัดจำนวนครั้ง',
    typeof p.per_customer_limit === 'number' && `คนละ ${p.per_customer_limit} ครั้ง`,
  ].filter(Boolean).join(' · ');
}

export function aiChangeLines(kind: AiChangeKind, rows: readonly AiChangeRow[]): AiChangeLine[] {
  return rows.flatMap((r): AiChangeLine[] => {
    const before = r.before ?? {};
    switch (kind) {
      case 'prices': return PRICES.filter(([k]) => before[k] !== r.after[k]).map(([k, label]) => ({ name: r.name, label, before: money(before[k]), after: money(r.after[k]) }));
      case 'on_menu': return [{ name: r.name, label: 'ในเมนู', before: before.active ? 'แสดง' : 'ไม่แสดง', after: r.after.active ? 'แสดง' : 'ไม่แสดง' }];
      case 'sold_out': return [{ name: r.name, label: r.branch ?? '', before: STATES[String(before.state)] ?? '-', after: STATES[String(r.after.state)] ?? '-' }];
      case 'add_dishes': return [newDish(r)];
      case 'setup': return [setupLine(r)];
      case 'promotion': return [{ name: r.name, label: '', before: null, after: promotionLine(r.after) }];
      case 'stop_promotion': return [{ name: r.name, label: 'สถานะ', before: 'เปิดอยู่', after: 'หยุด' }];
    }
  });
}
