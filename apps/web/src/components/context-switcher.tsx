"use client";
import { usePathname } from "next/navigation";
import { DropdownMenu, Icon, type MenuItem } from "./ui";

export interface SwitcherTenant {
  id: string;
  name: string;
  brandWide: boolean;
  branches: Array<{ id: string; name: string }>;
}

/** Shows the shop/branch being viewed; opens a list of every shop and branch the user can reach. */
export function ContextSwitcher({ tenants }: { tenants: SwitcherTenant[] }) {
  const path = usePathname();
  const [, , tenantId, , branchId] = path.split("/");
  const tenant = tenants.find((t) => t.id === tenantId);
  const branch = tenant?.branches.find((b) => b.id === branchId);
  if (tenants.length === 0) return null;

  const items: MenuItem[] = tenants.flatMap((t, i) => [
    ...(i > 0 ? [{ kind: "separator" } as const] : []),
    { kind: "label", label: t.name } as const,
    ...(t.brandWide ? [{ kind: "link", label: "ภาพรวมร้าน", href: `/t/${t.id}`, icon: "store" } as const] : []),
    ...t.branches.map((b) => ({ kind: "link", label: b.name, href: `/t/${t.id}/b/${b.id}`, icon: "utensils" }) as const),
  ]);

  return (
    <DropdownMenu
      align="start"
      items={items}
      label="เลือกร้านหรือสาขา"
      triggerClassName="flex h-9 max-w-[16rem] items-center gap-2 rounded-lg px-2.5 text-sm hover:bg-stone-100 aria-expanded:bg-stone-100 pointer-coarse:h-11"
      trigger={
        <>
          <span className="truncate font-medium text-stone-900">{tenant ? tenant.name : "เลือกร้าน"}</span>
          {branch && <span className="truncate text-stone-500">/ {branch.name}</span>}
          <Icon name="chevron-down" size={16} className="text-stone-400" />
        </>
      }
    />
  );
}
