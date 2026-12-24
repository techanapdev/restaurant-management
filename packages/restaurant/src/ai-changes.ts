import { baht, formatTHB } from './money';

/**
 * What an AI app wants to change in a shop, or changed, in words: one line per dish with the value
 * before and after. Money is in baht, as the database stores it.
 */
export type AiChangeKind = 'prices' | 'on_menu' | 'sold_out' | 'add_dishes' | 'promotion' | 'stop_promotion';

type Side = Record<string, unknown>;
export interface AiChangeRow { name: string; branch?: string; before?: Side; after: Side }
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
    case 'stop_promotion': return `หยุดโปรโมชัน ${rows.length} รายการ`;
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
      case 'add_dishes': return [{
        name: r.name, label: String(r.after.category), before: null,
        after: PRICES.filter(([k]) => k === 'price' || typeof r.after[k] === 'number').map(([k, label]) => (k === 'price' ? money(r.after[k]) : `${label} ${money(r.after[k])}`)).join(' · '),
      }];
      case 'promotion': return [{ name: r.name, label: '', before: null, after: promotionLine(r.after) }];
      case 'stop_promotion': return [{ name: r.name, label: 'สถานะ', before: 'เปิดอยู่', after: 'หยุด' }];
    }
  });
}
