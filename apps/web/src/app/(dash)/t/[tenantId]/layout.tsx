import { Suspense } from "react";
import { can } from "@rm/platform/rbac";
import { SectionTabs, type SectionNavData } from "@/components/section-tabs";
import { getAccess, getReachableTenants } from "@/lib/dal";

/** Every shop page gets the section tabs; which tabs depends on the user's roles. */
export default function TenantLayout({ children, params }: LayoutProps<"/t/[tenantId]">) {
  return (
    <>
      <Suspense fallback={<div className="h-12 border-b border-stone-200 bg-white" />}>
        <TenantNav params={params} />
      </Suspense>
      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">{children}</div>
    </>
  );
}

async function TenantNav({ params }: { params: LayoutProps<"/t/[tenantId]">["params"] }) {
  const { tenantId } = await params;
  const [{ scopes }, tenants] = await Promise.all([getAccess(), getReachableTenants()]);
  const tenant = tenants.find((t) => t.id === tenantId);
  if (!tenant) return null;
  const base = `/t/${tenantId}`;
  // Staff pages are shop-level URLs; branch managers (no brand list) reach them from their branch tabs.
  const canAnywhere = (perms: Parameters<typeof can>[1][]) =>
    tenant.branches.some((b) => perms.some((p) => can(scopes, p, { tenantId, branchId: b.id }))) ||
    perms.some((p) => can(scopes, p, { tenantId }));
  const transfers = canAnywhere(["staff.read", "staff.loan", "staff.transfer.request", "staff.transfer.approve"]);

  const data: SectionNavData = {
    brand: tenant.brandWide
      ? [
          { href: base, label: "ภาพรวม", exact: true },
          { href: `${base}/menu/items`, label: "เมนูและราคา" },
          { href: `${base}/menu`, label: "รูปเมนู", exact: true },
          { href: `${base}/menu/modifiers`, label: "ตัวเลือกเสริม" },
          { href: `${base}/menu/buffets`, label: "บุฟเฟต์" },
          { href: `${base}/discounts`, label: "ส่วนลดและแต้ม" },
          ...(can(scopes, "promo.manage", { tenantId }) ? [{ href: `${base}/promotions`, label: "โปรโมชัน" }] : []),
          { href: `${base}/members`, label: "ลูกค้า" },
          ...(can(scopes, "tenant.update", { tenantId }) ? [{ href: `${base}/line`, label: "เชื่อม LINE" }] : []),
          { href: `${base}/payout`, label: "บัญชีรับเงิน" },
          ...(can(scopes, "tenant.update", { tenantId }) ? [{ href: `${base}/plan`, label: "แพ็กเกจ" }] : []),
          ...(can(scopes, "branch.manage", { tenantId }) ? [{ href: `${base}/branches`, label: "สาขา" }] : []),
          ...(can(scopes, "staff.manage", { tenantId }) ? [{ href: `${base}/staff`, label: "พนักงาน" }] : []),
          ...(transfers ? [{ href: `${base}/staff-transfers`, label: "ย้าย / ยืมตัวพนักงาน" }] : []),
          ...(can(scopes, "support.grant", { tenantId }) ? [{ href: `${base}/support`, label: "ทีมเซตอัป" }] : []),
        ]
      : null,
    branches: tenant.branches.map((b) => {
      const at = `${base}/b/${b.id}`;
      const scope = { tenantId, branchId: b.id };
      return {
        id: b.id,
        name: b.name,
        tabs: [
          { href: at, label: "ภาพรวมสาขา", exact: true },
          ...(can(scopes, "dayclose.perform", scope) || can(scopes, "report.read", scope)
            ? [{ href: `${at}/day-close`, label: "ปิดรอบ" }]
            : []),
          ...(can(scopes, "branch.settings", scope)
            ? [
                { href: `${at}/reservations`, label: "การจองโต๊ะ" },
                { href: `${at}/billing`, label: "นโยบายบิล" },
                { href: `${at}/buffet-prices`, label: "ราคาบุฟเฟต์" },
                { href: `${at}/printers`, label: "เครื่องพิมพ์" },
              ]
            : []),
          ...(can(scopes, "staff.manage", scope) ? [{ href: `${at}/pos-access`, label: "พนักงาน PIN และเครื่อง" }] : []),
          ...(!tenant.brandWide && can(scopes, "staff.manage", scope) ? [{ href: `${base}/staff`, label: "พนักงาน" }] : []),
          ...(!tenant.brandWide && transfers ? [{ href: `${base}/staff-transfers`, label: "ย้าย / ยืมตัวพนักงาน" }] : []),
        ],
      };
    }),
  };
  return <SectionTabs tenantId={tenantId} data={data} />;
}
