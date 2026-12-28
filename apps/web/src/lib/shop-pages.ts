import { can, owns, type AccessScope } from "@rm/platform/rbac";
import type { PlanFeatures } from "@rm/platform/billing";
import type { ReachableTenant } from "./dal";

export interface SectionTab {
  href: string;
  label: string;
  /** Match only this exact path (overview pages), not its sub-pages. */
  exact?: boolean;
}

export interface SectionGroup {
  /** Heading in the side menu; the first group has none. */
  title?: string;
  tabs: SectionTab[];
}

export interface SectionNavData {
  /** Brand-wide pages, when the user has a brand-wide role. */
  brand: SectionGroup[] | null;
  branches: Array<{ id: string; name: string; groups: SectionGroup[] }>;
}

export interface ShopPagesInput {
  tenant: ReachableTenant;
  scopes: AccessScope[];
  /** What the shop's plan includes. */
  has: PlanFeatures;
  /** The shop pays us (not billed by a partner): its menu shows our plans. */
  paysUs: boolean;
}

/**
 * Every page of a shop this user may open, grouped as in the shop's side menu. The side menu and the
 * search box both read it, so a page added here can be found too. Showing a page is not permission:
 * each page and the database check again.
 */
export function shopPages({ tenant, scopes, has, paysUs }: ShopPagesInput): SectionNavData {
  const tenantId = tenant.id;
  const base = `/t/${tenantId}`;
  // Staff pages are shop-level URLs; branch managers (no brand list) reach them from their branch tabs.
  const canAnywhere = (perms: Parameters<typeof can>[1][]) =>
    tenant.branches.some((b) => perms.some((p) => can(scopes, p, { tenantId, branchId: b.id }))) ||
    perms.some((p) => can(scopes, p, { tenantId }));
  const transfers = canAnywhere(["staff.read", "staff.loan", "staff.transfer.request", "staff.transfer.approve"]);

  const preview = tenant.branches.some((b) => can(scopes, "branch.settings", { tenantId, branchId: b.id }));

  return {
    brand: tenant.brandWide
      ? [
          { tabs: [{ href: base, label: "ภาพรวม", exact: true }] },
          {
            title: "เมนูอาหาร",
            tabs: [
              { href: `${base}/menu/items`, label: "เมนูและราคา" },
              { href: `${base}/menu/times`, label: "เมนูตามเวลา" },
              { href: `${base}/menu/modifiers`, label: "ตัวเลือกเสริม" },
              { href: `${base}/menu/buffets`, label: "บุฟเฟต์" },
              ...(has.stock && can(scopes, "stock.write", { tenantId }) ? [{ href: `${base}/menu/ingredients`, label: "วัตถุดิบและสูตร" }] : []),
            ],
          },
          {
            title: "ลูกค้า",
            tabs: [
              { href: `${base}/members`, label: "ลูกค้า" },
              ...(can(scopes, "promo.manage", { tenantId }) ? [{ href: `${base}/promotions`, label: "โปรโมชัน" }] : []),
              { href: `${base}/discounts`, label: "ส่วนลดและแต้ม" },
              ...(can(scopes, "tenant.update", { tenantId }) ? [{ href: `${base}/line`, label: "เชื่อม LINE" }] : []),
              ...(preview ? [{ href: `${base}/customer-view`, label: "มุมมองลูกค้า" }] : []),
            ],
          },
          {
            title: "ร้านและทีม",
            tabs: [
              ...(can(scopes, "branch.manage", { tenantId }) ? [{ href: `${base}/branches`, label: "สาขา" }] : []),
              ...(can(scopes, "staff.manage", { tenantId }) ? [{ href: `${base}/staff`, label: "พนักงาน" }] : []),
              ...(transfers ? [{ href: `${base}/staff-transfers`, label: "ย้าย / ยืมตัวพนักงาน" }] : []),
              { href: `${base}/payout`, label: "บัญชีรับเงิน" },
              ...(can(scopes, "tenant.update", { tenantId }) || can(scopes, "settings.manage", { tenantId }) ? [{ href: `${base}/tax`, label: "ข้อมูลภาษี" }] : []),
              ...(can(scopes, "audit.read", { tenantId }) ? [{ href: `${base}/history`, label: "ประวัติการแก้ไข" }] : []),
              ...(can(scopes, "tenant.update", { tenantId }) ? [{ href: `${base}/plan`, label: paysUs ? "แพ็กเกจ" : "ติดต่อพาร์ตเนอร์" }] : []),
              ...(owns(scopes, tenantId) ? [{ href: `${base}/connections`, label: "เชื่อมระบบอื่น" }] : []),
              ...(can(scopes, "support.grant", { tenantId }) ? [{ href: `${base}/support`, label: "ทีมเซตอัป" }] : []),
            ],
          },
        ]
      : null,
    branches: tenant.branches.map((b) => {
      const at = `${base}/b/${b.id}`;
      const scope = { tenantId, branchId: b.id };
      const settings = can(scopes, "branch.settings", scope);
      return {
        id: b.id,
        name: b.name,
        groups: [
          {
            tabs: [
              ...(can(scopes, "report.read", scope) ? [{ href: at, label: "ภาพรวมสาขา", exact: true }] : []),
              ...(can(scopes, "dayclose.perform", scope) || can(scopes, "report.read", scope) ? [{ href: `${at}/day-close`, label: "ปิดรอบ" }] : []),
              ...(can(scopes, "report.read", scope) ? [{ href: `${at}/reports`, label: "รายงานเมนู" }, { href: `${at}/forecast`, label: "เตรียมของ" }, { href: `${at}/feedback`, label: "คะแนนจากลูกค้า" }] : []),
              ...(can(scopes, "menu.override", scope) ? [{ href: `${at}/sold-out`, label: "ของหมด" }] : []),
              ...(has.stock && can(scopes, "stock.read", scope) ? [{ href: `${at}/stock`, label: "สต็อก" }] : []),
              ...(has.delivery_apps && can(scopes, "report.read", scope) ? [{ href: `${at}/delivery`, label: "แอปเดลิเวอรี" }] : []),
              ...(has.accounting && can(scopes, "report.read", scope) ? [{ href: `${at}/accounting`, label: "ไฟล์ส่งบัญชี" }] : []),
              ...(settings ? [{ href: `${at}/reservations`, label: "การจองโต๊ะ" }, { href: `${at}/customer-view`, label: "มุมมองลูกค้า" }] : []),
            ],
          },
          {
            title: "ตั้งค่าสาขา",
            tabs: settings
              ? [
                  { href: `${at}/billing`, label: "นโยบายบิล" },
                  { href: `${at}/buffet-prices`, label: "ราคาบุฟเฟต์" },
                  { href: `${at}/qr`, label: "QR สั่งอาหาร" },
                  { href: `${at}/preorders`, label: "สั่งล่วงหน้า" },
                  { href: `${at}/pickup`, label: "เรียกคิวรับอาหาร" },
                  { href: `${at}/printers`, label: "เครื่องพิมพ์" },
                  { href: `${at}/status`, label: "สถานะระบบ" },
                ]
              : [],
          },
          {
            title: "พนักงาน",
            tabs: [
              ...(can(scopes, "shift.manage", scope) ? [{ href: `${at}/shifts`, label: "กะและค่าแรง" }] : []),
              ...(can(scopes, "staff.manage", scope) ? [{ href: `${at}/pos-access`, label: "พนักงาน PIN และเครื่อง" }] : []),
              ...(!tenant.brandWide && can(scopes, "staff.manage", scope) ? [{ href: `${base}/staff`, label: "พนักงาน" }] : []),
              ...(!tenant.brandWide && transfers ? [{ href: `${base}/staff-transfers`, label: "ย้าย / ยืมตัวพนักงาน" }] : []),
            ],
          },
        ],
      };
    }),
  };
}
