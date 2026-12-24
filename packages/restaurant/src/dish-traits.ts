/**
 * What kind of food people order, read from dish and option names: the meat, the style and how
 * spicy. Plain word lists, no AI, so the same name always gives the same answer. Names it can't
 * place are counted and reported, never guessed.
 */

// Words that contain another word's letters but mean something else.
const DECOYS: ReadonlyArray<[RegExp, string]> = [
  [/ไข่มุก|น้ำปลา|ปลาร้า|ปูอัด|เนื้อ(?:มะพร้าว|ตาล|ผลไม้)|น้ำมันหอย|ซอสหอยนางรม|ครีมหอย|ไข่ผำ/g, ' '],
  [/ปลาหมึก/g, 'หมึก'],
  [/เนื้อ(?=หมู|ไก่|ปลา|ปู|กุ้ง|เป็ด|แกะ)/g, ''],
];

const MEATS: ReadonlyArray<[string, RegExp]> = [
  ['หมูกรอบ', /หมูกรอบ/],
  ['หมู', /หมู(?!กรอบ)|เบคอน|แฮม|กุนเชียง|\bpork\b/i],
  ['ไก่', /ไก่|\bchicken\b/i],
  ['เนื้อวัว', /เนื้อ|วากิว|ริบอาย|\bbeef\b/i],
  ['กุ้ง', /กุ้ง|\b(?:shrimp|prawn)s?\b/i],
  ['ปลา', /ปลา|แซลมอน|ทูน่า|\b(?:fish|salmon|tuna)\b/i],
  ['หมึก', /หมึก|\bsquid\b/i],
  ['ปู', /ปู(?!น|่)|\bcrab\b/i],
  ['หอย', /หอย/],
  ['ทะเลรวม', /ทะเล|\bseafood\b/i],
  ['เป็ด', /เป็ด|\bduck\b/i],
  ['ไข่', /ไข่(?!ไก่|เป็ด)|\beggs?\b/i],
  ['เจ / มังสวิรัติ', /(?:^|[\s(/])เจ(?=$|[\s)/])|อาหารเจ|มังสวิรัติ|วีแกน|เต้าหู้|\b(?:vegan|vegetarian|tofu)\b/i],
];

// The first that fits: "ข้าวผัดกะเพรา" is kaprao, "ต้มยำ" is not a ยำ.
const STYLES: ReadonlyArray<[string, RegExp]> = [
  ['กะเพรา', /กะเพรา|กระเพรา|กะเพา|\bkaprao\b/i],
  ['ต้มยำ', /ต้มยำ/],
  ['เส้น', /ก๋วยเตี๋ยว|ผัดไทย|ราดหน้า|ซีอิ๊ว|บะหมี่|เส้น|ขนมจีน|ราเมน|ราเม็ง|สปาเก|พาสต้า|มาม่า|วุ้นเส้น|\b(?:noodle|pasta|ramen)s?\b/i],
  ['ข้าวผัด', /ข้าวผัด|\bfried rice\b/i],
  ['แกง / ต้ม', /แกง|ต้ม|พะแนง|มัสมั่น|ซุป|สุกี้|ชาบู|\b(?:curry|soup)\b/i],
  ['ยำ / ตำ', /ยำ|ตำ|ลาบ|น้ำตก|พล่า|สลัด|\bsalad\b/i],
  ['ทอด', /ทอด|กรอบ|\bfried\b/i],
  ['ย่าง', /ย่าง|ปิ้ง|\b(?:grill|bbq)/i],
  ['ผัด', /ผัด/],
];

const SPICE: ReadonlyArray<[string, RegExp]> = [
  ['ไม่เผ็ด', /ไม่(?:ใส่)?(?:เผ็ด|พริก)/],
  ['เผ็ดน้อย', /เผ็ดน้อย|พริกน้อย/],
  ['เผ็ดมาก', /เผ็ด(?:มาก|จัด|สุด)|พริกเยอะ/],
  ['เผ็ดปกติ', /เผ็ด/],
];

const DRINK = /เครื่องดื่ม|\b(?:drinks?|beverages?)\b/i;
const DESSERT = /ของหวาน|ขนม(?!จีน)|\bdesserts?\b/i;

const clean = (s: string) => DECOYS.reduce((t, [from, to]) => t.replace(from, to), s.normalize('NFC'));

export interface DishTraits {
  meats: string[];
  /** Null when the name says nothing we know. */
  style: string | null;
  spice: string | null;
}

export function dishTraits(dish: { name: string; category?: string | null; options?: readonly string[] }): DishTraits {
  const category = dish.category ?? '';
  const spice = SPICE.find(([, re]) => (dish.options ?? []).some((o) => re.test(o)))?.[0] ?? null;
  if (DRINK.test(category)) return { meats: [], style: 'เครื่องดื่ม', spice };
  const name = clean(dish.name);
  if (DESSERT.test(category)) return { meats: [], style: 'ของหวาน', spice };
  const words = [name, ...(dish.options ?? []).filter((o) => !/^\s*(?:ไม่|งด)/.test(o)).map(clean)];
  return {
    meats: MEATS.filter(([, re]) => words.some((w) => re.test(w))).map(([meat]) => meat),
    style: STYLES.find(([, re]) => re.test(name))?.[0] ?? null,
    spice,
  };
}

/** Dishes ordered, grouped by name, options and hour of the day (0-23). Money in baht, as the API gives it. */
export interface OrderedRow {
  name: string;
  category: string | null;
  options: readonly string[];
  hour: number;
  qty: number;
  sales: number;
}

export interface Share {
  name: string;
  qty: number;
  sales: number;
  /** Percent of all dishes ordered. Meats can add up to more than 100: a dish may have two. */
  percent: number;
}

const PARTS: ReadonlyArray<[string, (hour: number) => boolean]> = [
  ['เช้า (05-10 น.)', (h) => h >= 5 && h < 11],
  ['กลางวัน (11-13 น.)', (h) => h >= 11 && h < 14],
  ['บ่าย (14-16 น.)', (h) => h >= 14 && h < 17],
  ['เย็น (17-20 น.)', (h) => h >= 17 && h < 21],
  ['ดึก (21-04 น.)', (h) => h >= 21 || h < 5],
];

const round = (n: number) => Math.round(n * 100) / 100;

function shares(rows: readonly OrderedRow[], keysOf: (r: OrderedRow) => readonly (string | null)[], total: number): Share[] {
  const sums = new Map<string, { qty: number; sales: number }>();
  for (const r of rows) {
    for (const key of keysOf(r)) {
      if (key === null) continue;
      const s = sums.get(key) ?? { qty: 0, sales: 0 };
      sums.set(key, { qty: s.qty + r.qty, sales: s.sales + r.sales });
    }
  }
  return [...sums]
    .map(([name, s]) => ({ name, qty: s.qty, sales: round(s.sales), percent: total === 0 ? 0 : Math.round((s.qty / total) * 1000) / 10 }))
    .sort((a, b) => b.qty - a.qty || a.name.localeCompare(b.name, 'th'));
}

/** Best sellers first, by how many were ordered or by sales. */
export function rankDishes(rows: readonly OrderedRow[], by: 'qty' | 'sales'): Share[] {
  const all = shares(rows, (r) => [r.name], rows.reduce((n, r) => n + r.qty, 0));
  return by === 'qty' ? all : [...all].sort((a, b) => b.sales - a.sales);
}

export interface EatingHabits {
  dishes: number;
  meats: Share[];
  styles: Share[];
  spice: Share[];
  options: Share[];
  partsOfDay: Array<{ part: string; qty: number; percent: number; top: string[] }>;
  /** Food (not drinks or sweets) whose name told neither meat nor style. */
  unknown: { qty: number; names: string[] };
}

export function eatingHabits(rows: readonly OrderedRow[]): EatingHabits {
  const total = rows.reduce((n, r) => n + r.qty, 0);
  const traits = new Map(rows.map((r) => [r, dishTraits(r)] as const));
  const of = (r: OrderedRow) => traits.get(r)!;
  const unknown = rows.filter((r) => of(r).meats.length === 0 && of(r).style === null);
  return {
    dishes: total,
    meats: shares(rows, (r) => of(r).meats, total),
    styles: shares(rows, (r) => [of(r).style], total),
    spice: shares(rows, (r) => [of(r).spice], total),
    options: shares(rows, (r) => r.options, total).slice(0, 15),
    partsOfDay: PARTS.flatMap(([part, inside]) => {
      const some = rows.filter((r) => inside(r.hour));
      const qty = some.reduce((n, r) => n + r.qty, 0);
      return qty === 0 ? [] : [{ part, qty, percent: Math.round((qty / total) * 1000) / 10, top: rankDishes(some, 'qty').slice(0, 3).map((d) => d.name) }];
    }),
    unknown: { qty: unknown.reduce((n, r) => n + r.qty, 0), names: rankDishes(unknown, 'qty').slice(0, 10).map((d) => d.name) },
  };
}
