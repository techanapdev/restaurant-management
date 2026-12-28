/**
 * How-to guides for the main jobs in a shop, written once and shown in two places: as tour tips on the
 * screens themselves (each step points at an element marked `data-tour="<anchor>"`) and as articles in
 * the help center. Plain data and pure functions only, so any surface can read them.
 */

/** The screens a guide can walk through. The app maps each to its route. */
export const GUIDE_SCREENS = ["floor", "pos", "checkout", "menu-items", "day-close"] as const;
export type GuideScreen = (typeof GUIDE_SCREENS)[number];

/** What each screen is called, for "carry on at …" lines and help articles. */
export const SCREEN_NAMES: Record<GuideScreen, string> = {
  floor: "ผังโต๊ะ",
  pos: "หน้าสั่งอาหาร (POS)",
  checkout: "หน้าเช็กบิล",
  "menu-items": "เมนูและราคา",
  "day-close": "ปิดรอบรายวัน",
};

export interface GuideStep {
  screen: GuideScreen;
  /** The `data-tour` value of the element to point at. Without one (or when it isn't on screen) the tip shows in the middle. */
  anchor?: string;
  title: string;
  body: string;
}

export interface Guide {
  id: string;
  title: string;
  /** One line: what the reader gets done. */
  summary: string;
  /** Who usually does it, in the shop's words. */
  who: string;
  /** Words people may search with besides the title (for the search bar and help center). */
  keywords: readonly string[];
  steps: readonly GuideStep[];
}

export const GUIDES = [
  {
    id: "table-to-payment",
    title: "เปิดโต๊ะ สั่งอาหาร จนรับเงิน",
    summary: "รับลูกค้าเข้าโต๊ะ ส่งออร์เดอร์เข้าครัว แล้วออกบิลและรับชำระ",
    who: "พนักงานหน้าร้าน แคชเชียร์",
    keywords: ["เปิดโต๊ะ", "นั่งโต๊ะ", "สั่งอาหาร", "ส่งครัว", "เช็กบิล", "คิดเงิน", "รับเงิน", "ชำระเงิน", "พร้อมเพย์"],
    steps: [
      { screen: "floor", anchor: "floor-tables", title: "แตะโต๊ะว่าง",
        body: "โต๊ะที่เขียนว่า “ว่าง” คือโต๊ะว่าง แตะโต๊ะที่ลูกค้าจะนั่ง ถ้านั่งหลายโต๊ะ แตะเพิ่มได้อีก" },
      { screen: "floor", anchor: "floor-seat-bar", title: "กด “เปิดโต๊ะ”",
        body: "ใส่จำนวนผู้ใหญ่และเด็ก (และแพ็กเกจบุฟเฟต์ถ้ามี) แล้วยืนยัน โต๊ะจะเปลี่ยนเป็นมีลูกค้า" },
      { screen: "floor", anchor: "floor-order", title: "กด “สั่งอาหาร”",
        body: "แตะโต๊ะที่มีลูกค้า แผงของโต๊ะจะมีปุ่มสั่งอาหาร กดเพื่อไปหน้า POS ของโต๊ะนั้น" },
      { screen: "pos", anchor: "pos-categories", title: "เลือกหมวดเมนู",
        body: "แตะหมวดเพื่อกรองเมนู หรือดูทั้งหมดก็ได้" },
      { screen: "pos", anchor: "pos-menu", title: "แตะเมนูเพื่อใส่ตะกร้า",
        body: "แตะซ้ำเพื่อเพิ่มจำนวน เมนูที่มีตัวเลือก (เช่น ระดับความเผ็ด) จะถามก่อนใส่ตะกร้า เมนูที่หมดจะกดไม่ได้" },
      { screen: "pos", anchor: "pos-send", title: "กด “ส่งออร์เดอร์”",
        body: "ออร์เดอร์จะไปที่ครัวทันที ถ้าเน็ตหลุด ระบบเก็บไว้ในเครื่องและส่งให้เองเมื่อกลับมาออนไลน์ เสร็จแล้วกลับไปที่ผังโต๊ะ" },
      { screen: "floor", anchor: "floor-checkout", title: "กด “เช็กบิล” เมื่อลูกค้าพร้อมจ่าย",
        body: "แตะโต๊ะเดิมในผังโต๊ะ แล้วกดเช็กบิลในแผงของโต๊ะ" },
      { screen: "checkout", anchor: "checkout-issue", title: "ออกบิล",
        body: "รวมทุกรายการที่สั่งเป็นบิล ตรวจรายการ ใส่ส่วนลด แยกบิล หรือพิมพ์ใบแจ้งยอดได้หลังออกบิล" },
      { screen: "checkout", anchor: "checkout-pay", title: "รับชำระเงิน",
        body: "เลือกช่องทางที่ลูกค้าจ่าย เช่น เงินสด พร้อมเพย์ บัตร หรือโอน แล้วยืนยัน ชำระครบแล้วโต๊ะจะปิดและว่างให้ลูกค้าถัดไป" },
    ],
  },
  {
    id: "add-menu-item",
    title: "เพิ่มเมนูใหม่",
    summary: "เพิ่มอาหารหรือเครื่องดื่มพร้อมราคา ให้ขึ้นใน POS และเมนู QR ทุกสาขา",
    who: "เจ้าของร้าน ผู้จัดการ",
    keywords: ["เมนู", "เพิ่มเมนู", "ราคา", "หมวด", "รูปเมนู", "แก้ราคา"],
    steps: [
      { screen: "menu-items", anchor: "menu-category", title: "สร้างหมวดก่อน (ถ้ายังไม่มี)",
        body: "พิมพ์ชื่อหมวด เช่น ของหวาน แล้วกด “เพิ่มหมวด” เมนูใน POS จะจัดตามหมวดนี้" },
      { screen: "menu-items", anchor: "menu-add", title: "กด “เพิ่มเมนู”",
        body: "ใส่ชื่อ หมวด และราคาทานที่ร้าน ตั้งราคากลับบ้านหรือเดลิเวอรีแยกได้ ใส่รูปและตัวเลือกเสริมได้ แล้วกดบันทึก" },
      { screen: "menu-items", anchor: "menu-list", title: "แก้ไขหรือปิดขายภายหลัง",
        body: "แตะเมนูในรายการเพื่อแก้ราคาหรือปิดขาย การเปลี่ยนแปลงใช้กับทุกสาขาและขึ้นใน POS ทันที" },
    ],
  },
  {
    id: "close-shift",
    title: "ปิดกะและปิดรอบวัน",
    summary: "นับเงินในลิ้นชัก เทียบกับยอดที่ควรมี แล้วส่งต่อกะหรือปิดรอบของวัน",
    who: "ผู้จัดการสาขา",
    keywords: ["ปิดกะ", "เปลี่ยนกะ", "ปิดวัน", "ปิดรอบ", "นับเงิน", "ลิ้นชัก", "เงินขาด", "เงินเกิน", "สรุปยอด"],
    steps: [
      { screen: "day-close", anchor: "dayclose-stats", title: "ดูยอดของวันนี้",
        body: "ยอดรับเงิน เงินสด และเงินสดที่ควรมีในลิ้นชัก อัปเดตเองทุกครั้งที่มีการขาย" },
      { screen: "day-close", anchor: "dayclose-drawer", title: "ลิ้นชักเงินสด",
        body: "เปิดลิ้นชักพร้อมเงินทอนตอนเริ่มกะ ระหว่างวันบันทึกเงินเข้าหรือเงินออกที่นี่ เพื่อให้ยอดที่ควรมีตรง" },
      { screen: "day-close", anchor: "dayclose-count", title: "นับเงินแล้วเทียบยอด",
        body: "ใส่จำนวนธนบัตรและเหรียญ ระบบบอกว่าเงินขาดหรือเกินเท่าไร ถ้าไม่ตรงให้เขียนเหตุผลในหมายเหตุ" },
      { screen: "day-close", anchor: "dayclose-actions", title: "ปิดลิ้นชัก (เปลี่ยนกะ) หรือปิดรอบวัน",
        body: "เปลี่ยนกะระหว่างวันให้กด “ปิดลิ้นชัก” แล้วกะถัดไปเปิดลิ้นชักใหม่ หมดวันให้กด “ปิดรอบวัน” เพื่อสรุปยอดและพิมพ์ใบสรุป" },
      { screen: "day-close", anchor: "dayclose-history", title: "ดูการปิดรอบที่ผ่านมา",
        body: "แตะรายการเพื่อดูรายละเอียดหรือพิมพ์ใบสรุปย้อนหลัง" },
    ],
  },
] as const satisfies readonly Guide[];

export type GuideId = (typeof GUIDES)[number]["id"];

export const guideById = (id: string): Guide | undefined => GUIDES.find((g) => g.id === id);

/** Guides with at least one step on this screen, in the order above. */
export const guidesFor = (screen: GuideScreen): Guide[] => GUIDES.filter((g) => g.steps.some((s) => s.screen === screen));

/**
 * Where a tour should pick up when someone lands on `screen` while on step `from`: that step if it is on this
 * screen, else the next one that is (a guide moves on when they follow it to the next screen). Undefined when
 * nothing is left here; a later screen may still have steps.
 *
 * `leaving` means the reader has just finished the step before `from` and hasn't reached its screen yet. While they
 * are still where they were, nothing shows: the next step here comes after the work on the other screen.
 */
export function resumeStep(guide: Guide, from: number, screen: GuideScreen, leaving = false): number | undefined {
  if (leaving && guide.steps[from - 1]?.screen === screen && nextScreen(guide, from - 1)) return undefined;
  for (let i = Math.max(0, from); i < guide.steps.length; i++) if (guide.steps[i]!.screen === screen) return i;
  return undefined;
}

/** The screen the reader goes to next after step `at`, when it differs from the step's own; undefined at the end or on the same screen. */
export function nextScreen(guide: Guide, at: number): GuideScreen | undefined {
  const here = guide.steps[at]?.screen;
  const next = guide.steps[at + 1]?.screen;
  return next && next !== here ? next : undefined;
}

/** A guide as text, for a help article, a print-out or a search result's preview. */
export function guideOutline(guide: Guide): string {
  return [guide.title, guide.summary, ...guide.steps.map((s, i) => `${i + 1}. ${s.title} (${SCREEN_NAMES[s.screen]}): ${s.body}`)].join("\n");
}
