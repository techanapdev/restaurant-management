import { baht, roundSatang, sum, type Satang } from './money';

/** A dish on paid bills over some days, as the database returns it. Baht. */
export interface DishSales {
  id: string | null;
  name: string;
  category: string | null;
  qty: number;
  /** Less its share of the bill's discount, and VAT. */
  sales: number;
  /** One dish by today's recipe and the latest ingredient prices; null when not all of it is known. */
  unitCost: number | null;
  recipe: boolean;
}

export interface DishProfit extends Pick<DishSales, 'id' | 'name' | 'category' | 'qty' | 'recipe'> {
  sales: Satang;
  cost: Satang | null;
  profit: Satang | null;
  /** Profit as a whole percentage of sales. */
  margin: number | null;
}

const percent = (part: Satang, whole: Satang): number | null => (whole > 0 ? Math.round((part / whole) * 100) : null);

export function dishProfit(d: DishSales): DishProfit {
  const sales = baht(d.sales);
  const cost = d.unitCost === null ? null : roundSatang(d.unitCost * d.qty * 100);
  const profit = cost === null ? null : sales - cost;
  return { id: d.id, name: d.name, category: d.category, qty: d.qty, recipe: d.recipe, sales, cost, profit, margin: profit === null ? null : percent(profit, sales) };
}

/** Everything sold, and the profit of the dishes whose cost is known (their own sales are the base of the margin). */
export function profitTotals(dishes: readonly DishProfit[]) {
  const known = dishes.filter((d) => d.profit !== null);
  const profit = sum(known.map((d) => d.profit!));
  return {
    sales: sum(dishes.map((d) => d.sales)),
    cost: sum(known.map((d) => d.cost!)),
    profit,
    margin: percent(profit, sum(known.map((d) => d.sales))),
    unknown: dishes.length - known.length,
  };
}

export const DISH_ORDERS = ['profit', 'margin', 'sales', 'qty'] as const;
export type DishOrder = (typeof DISH_ORDERS)[number];
/** Highest first; dishes without a known cost go last when sorting by profit or margin. */
export const sortDishes = (dishes: readonly DishProfit[], by: DishOrder): DishProfit[] =>
  [...dishes].sort((a, b) => (b[by] ?? -Infinity) - (a[by] ?? -Infinity) || a.name.localeCompare(b.name, 'th'));

type Cell = string | number | null;

/** An order line as the database sends it: see order_lines() for the columns. */
export type OrderLine = [
  date: string, time: string, order: string, channel: string, table: string | null, dish: string, options: string | null, qty: number,
  price: number, buffet: boolean, status: string, voidReason: string | null, staff: string | null, bills: string | null,
  app: string | null, appRef: string | null,
];

const CHANNELS: Record<string, string> = { dine_in: 'ทานที่ร้าน', takeaway: 'กลับบ้าน', qr: 'ลูกค้าสแกน QR', line: 'LINE', delivery: 'เดลิเวอรี' };
const STATUSES: Record<string, string> = { pending: 'รอยืนยัน', sent: 'ส่งครัวแล้ว', preparing: 'กำลังทำ', ready: 'พร้อมเสิร์ฟ', served: 'เสิร์ฟแล้ว', voided: 'ยกเลิก' };

/** One line per dish ordered, cancelled ones included (their amount is 0). */
export const orderLineSheet = (lines: readonly OrderLine[], appName: (key: string) => string): Cell[][] => [
  ['วันที่', 'เวลา', 'ออร์เดอร์', 'ช่องทาง', 'โต๊ะ/คิว', 'เมนู', 'ตัวเลือก', 'จำนวน', 'ราคาต่อหน่วย', 'รวม', 'ในบุฟเฟต์', 'สถานะ', 'เหตุผลที่ยกเลิก', 'พนักงาน', 'บิลที่จ่ายแล้ว', 'แอป', 'เลขออร์เดอร์ของแอป'],
  ...lines.map(([date, time, order, channel, table, dish, options, qty, price, buffet, status, reason, staff, bills, app, appRef]): Cell[] => [
    date, time, order, CHANNELS[channel] ?? channel, table, dish, options, qty, price,
    status === 'voided' || buffet ? 0 : roundSatang(qty * price * 100) / 100,
    buffet ? 'ใช่' : null, STATUSES[status] ?? status, reason, staff, bills, app && appName(app), appRef,
  ]),
];
