import "server-only";
import type { Database } from "@rm/db";
import { planFeatures } from "@rm/platform/billing";
import { can } from "@rm/platform/rbac";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ApiError } from "@/lib/api/errors";
import { rows } from "@/lib/api/route";
import { getAccess, getReachableTenants, isPartnerBilled } from "@/lib/dal";
import { shopPages } from "@/lib/shop-pages";
import type { SearchEntry, SearchIndex } from "../schema";

type Db = SupabaseClient<Database>;

/** Most dishes a shop has; the search box keeps them all in the browser. */
const MAX_DISHES = 1000;

/**
 * Other words people type for a page, by the end of its address. Thai first, then the
 * English a cashier might know from another POS.
 */
const PAGE_WORDS: Record<string, string[]> = {
  "": ["หน้าแรก", "ยอดขาย", "สรุป", "dashboard", "overview"],
  "menu/items": ["เมนู", "ราคา", "อาหาร", "แก้ราคา", "รูปเมนู", "หมวด", "menu", "price"],
  "menu/times": ["เวลาขาย", "เมนูเช้า", "เมนูกลางวัน", "happy hour"],
  "menu/modifiers": ["ท็อปปิ้ง", "เพิ่มไข่", "ระดับความเผ็ด", "ขนาด", "options", "modifier", "add-on"],
  "menu/buffets": ["บุฟเฟ่ต์", "แพ็กเกจ", "buffet"],
  "menu/ingredients": ["สูตร", "ต้นทุน", "recipe", "cost"],
  members: ["สมาชิก", "แต้ม", "crm", "member"],
  promotions: ["คูปอง", "โปร", "ส่งข่าว", "coupon", "promotion"],
  discounts: ["ส่วนลด", "สะสมแต้ม", "แลกแต้ม", "discount", "points"],
  line: ["line", "ไลน์", "oa", "liff", "บอท", "แจ้งยอดเข้าไลน์"],
  "customer-view": ["หน้าลูกค้า", "ตัวอย่าง", "preview"],
  branches: ["เพิ่มสาขา", "branch"],
  staff: ["ทีม", "เชิญพนักงาน", "สิทธิ์", "บทบาท", "staff", "role"],
  "staff-transfers": ["ยืมคน", "ย้ายสาขา", "transfer"],
  payout: ["บัญชีธนาคาร", "รับเงิน", "พร้อมเพย์", "promptpay", "bank"],
  tax: ["ภาษี", "vat", "ใบกำกับภาษี", "เลขผู้เสียภาษี", "tax"],
  history: ["log", "ใครแก้", "audit"],
  plan: ["ค่าบริการ", "จ่ายเงิน", "อัปเกรด", "package", "billing"],
  connections: ["api", "webhook", "mcp", "ai", "claude", "chatgpt", "เชื่อม ai"],
  support: ["ช่วยตั้งค่า", "ทีมงาน", "support"],
  "day-close": ["ปิดยอด", "ปิดกะ", "ปิดร้าน", "นับเงิน", "ส่งยอด", "close"],
  reports: ["รายงาน", "ขายดี", "กำไร", "report", "export"],
  forecast: ["พยากรณ์", "เตรียมวัตถุดิบ", "prep", "forecast"],
  feedback: ["รีวิว", "คะแนน", "ความเห็น", "review", "rating"],
  "sold-out": ["หมด", "ปิดเมนู", "ของขาด", "86", "sold out"],
  stock: ["คลัง", "รับของ", "นับสต็อก", "ของเสีย", "inventory"],
  delivery: ["grab", "lineman", "line man", "shopeefood", "robinhood", "เดลิเวอรี่", "gp"],
  accounting: ["บัญชี", "นักบัญชี", "csv", "excel"],
  reservations: ["จอง", "จองโต๊ะ", "booking", "reservation"],
  billing: ["บิล", "ค่าบริการ", "service charge", "ปัดเศษ", "วิธีจ่าย"],
  "buffet-prices": ["ราคาบุฟเฟ่ต์"],
  qr: ["คิวอาร์", "สติกเกอร์โต๊ะ", "สแกนสั่ง", "qr order"],
  preorders: ["สั่งก่อน", "รับเอง", "ส่งเอง", "pre-order"],
  pickup: ["คิว", "เรียกคิว", "queue"],
  printers: ["พิมพ์", "ปริ้น", "ใบเสร็จ", "printer"],
  status: ["ระบบล่ม", "ออฟไลน์", "health", "status"],
  shifts: ["กะ", "ตารางงาน", "ค่าแรง", "ลงเวลา", "shift"],
  "pos-access": ["pin", "รหัสพนักงาน", "เครื่อง", "ipad", "แท็บเล็ต", "device"],
};

/** The screens staff work in all day; they are not in the side menu. */
const SCREENS = [
  { path: "pos", title: "เปิด POS", perm: "order.write", words: ["ขาย", "ขายหน้าร้าน", "ขายกลับบ้าน", "คิดเงิน", "สั่งอาหาร", "pos", "cashier"] },
  { path: "floor", title: "เปิดโต๊ะ (ผังโต๊ะ)", perm: "table.read", words: ["ผังโต๊ะ", "รับลูกค้า", "ย้ายโต๊ะ", "รวมโต๊ะ", "เช็กบิล", "เก็บเงิน", "table", "floor"] },
  { path: "kitchen", title: "จอครัว", perm: "kitchen.read", words: ["ครัว", "ออเดอร์ค้าง", "kitchen", "kds"] },
] as const;

const pageWords = (href: string, base: string) => PAGE_WORDS[href.slice(base.length).replace(/^\//, "")];

/** Everything the search box can find in one shop for this user: screens, pages and dishes. */
export async function getSearchIndex(db: Db, tenantId: string): Promise<SearchIndex> {
  const [{ scopes }, tenants, features] = await Promise.all([
    getAccess(),
    getReachableTenants(),
    db.rpc("shop_features", { p_tenant: tenantId }),
  ]);
  const tenant = tenants.find((t) => t.id === tenantId);
  if (!tenant) throw new ApiError(404, "not_found", "ไม่พบร้านนี้");
  const paysUs = tenant.brandWide && !(await isPartnerBilled(tenantId));
  const nav = shopPages({ tenant, scopes, has: planFeatures(features.data), paysUs });
  const base = `/t/${tenantId}`;
  const many = tenant.branches.length > 1;
  const entries: SearchEntry[] = [];

  for (const b of tenant.branches) {
    for (const s of SCREENS) {
      if (!can(scopes, s.perm, { tenantId, branchId: b.id })) continue;
      entries.push({ id: `screen:${b.id}:${s.path}`, kind: "action", title: s.title, href: `${base}/b/${b.id}/${s.path}`, context: b.name, keywords: [...s.words] });
    }
  }
  if (can(scopes, "menu.write", { tenantId })) {
    entries.push({ id: "action:new-dish", kind: "action", title: "เพิ่มเมนูใหม่", href: `${base}/menu/items?new=1`, keywords: ["เพิ่มอาหาร", "สร้างเมนู", "new menu", "add dish"] });
  }

  for (const g of nav.brand ?? []) {
    for (const t of g.tabs) entries.push({ id: `page:${t.href}`, kind: "page", title: t.label, href: t.href, context: g.title, keywords: pageWords(t.href, base) });
  }
  const seen = new Set(entries.map((e) => e.href));
  for (const b of nav.branches) {
    for (const g of b.groups) {
      for (const t of g.tabs) {
        if (seen.has(t.href)) continue; // shop-level staff pages appear under every branch
        seen.add(t.href);
        const own = t.href.startsWith(`${base}/b/${b.id}`);
        entries.push({
          id: `page:${t.href}`, kind: "page", title: t.label, href: t.href,
          context: own && (many || nav.brand) ? b.name : g.title,
          keywords: pageWords(t.href, own ? `${base}/b/${b.id}` : base),
        });
      }
    }
  }

  // Dishes open in the menu editor, so only for people who may change the menu.
  if (can(scopes, "menu.write", { tenantId })) {
    const dishes = await db.from("menu_items").select("id, name, active, menu_categories(name)")
      .eq("tenant_id", tenantId).order("sort").order("name").limit(MAX_DISHES).then(rows);
    for (const d of dishes) {
      entries.push({
        id: `dish:${d.id}`, kind: "dish", title: d.name, href: `${base}/menu/items?item=${d.id}`,
        context: d.active ? (d.menu_categories?.name ?? "เมนูอาหาร") : "ปิดขาย",
      });
    }
  }
  return { entries };
}
