import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { can } from "@rm/platform/rbac";
import { Skeleton } from "@/components/ui";
import { getAccess, getReachableTenants } from "@/lib/dal";
import { createClient } from "@/lib/supabase/server";
import { getBranding } from "@/modules/branding/server/branding-service";
import { CustomerView } from "@/modules/customer-view/server/customer-view";

export const metadata: Metadata = { title: "มุมมองลูกค้า" };

type Props = PageProps<"/t/[tenantId]/customer-view">;

/** The same preview from the shop's menu, which stays in place; the branch is picked on the page. */
export default function ShopCustomerViewPage(props: Props) {
  return (
    <Suspense fallback={<Skeleton className="h-[70vh]" />}>
      <View {...props} />
    </Suspense>
  );
}

async function View({ params, searchParams }: Props) {
  const [{ tenantId }, { branch }, { scopes }, tenants] = await Promise.all([params, searchParams, getAccess(), getReachableTenants()]);
  const branches = (tenants.find((t) => t.id === tenantId)?.branches ?? [])
    .filter((b) => can(scopes, "branch.settings", { tenantId, branchId: b.id })).map((b) => ({ id: b.id, name: b.name }));
  const chosen = branches.find((b) => b.id === branch) ?? branches[0];
  if (!chosen) notFound();
  const branding = can(scopes, "tenant.update", { tenantId }) ? await getBranding(await createClient(), tenantId) : null;
  return <CustomerView tenantId={tenantId} branchId={chosen.id} branches={branches} branding={branding} />;
}
