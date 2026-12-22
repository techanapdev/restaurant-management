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

  const data: SectionNavData = {
    brand: tenant.brandWide
      ? [
          { href: base, label: "ภาพรวม", exact: true },
          { href: `${base}/menu/items`, label: "เมนูและราคา" },
          { href: `${base}/menu`, label: "รูปเมนู", exact: true },
          { href: `${base}/menu/modifiers`, label: "ตัวเลือกเสริม" },
          { href: `${base}/menu/buffets`, label: "บุฟเฟต์" },
          { href: `${base}/discounts`, label: "ส่วนลดและแต้ม" },
          { href: `${base}/members`, label: "ลูกค้า" },
          { href: `${base}/payout`, label: "บัญชีรับเงิน" },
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
          ...(can(scopes, "branch.settings", scope)
            ? [{ href: `${at}/buffet-prices`, label: "ราคาบุฟเฟต์" }, { href: `${at}/printers`, label: "เครื่องพิมพ์" }]
            : []),
          ...(can(scopes, "staff.manage", scope) ? [{ href: `${at}/pos-access`, label: "พนักงาน PIN และเครื่อง" }] : []),
        ],
      };
    }),
  };
  return <SectionTabs tenantId={tenantId} data={data} />;
}
