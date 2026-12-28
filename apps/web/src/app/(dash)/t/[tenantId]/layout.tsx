import { Suspense } from "react";
import { SectionTabs } from "@/components/section-tabs";
import { getAccess, getReachableTenants, isPartnerBilled } from "@/lib/dal";
import { shopPages } from "@/lib/shop-pages";
import { shopFeatures } from "@/modules/plans/server/plan-service";

/** Every shop page gets the shop's menu; what is in it depends on the user's roles. */
export default function TenantLayout({ children, params }: LayoutProps<"/t/[tenantId]">) {
  return (
    <div className="lg:flex">
      <Suspense fallback={<div className="h-12 border-b border-stone-200 lg:h-[calc(100dvh-3.5rem)] lg:w-56 lg:shrink-0 lg:border-b-0 lg:border-r" />}>
        <TenantNav params={params} />
      </Suspense>
      <div className="min-w-0 flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8"><div className="mx-auto max-w-6xl">{children}</div></div>
    </div>
  );
}

async function TenantNav({ params }: { params: LayoutProps<"/t/[tenantId]">["params"] }) {
  const { tenantId } = await params;
  const [{ scopes }, tenants, has] = await Promise.all([getAccess(), getReachableTenants(), shopFeatures(tenantId)]);
  const tenant = tenants.find((t) => t.id === tenantId);
  if (!tenant) return null;
  // A shop opened by a partner is billed by them: no plans or prices of ours in its menu.
  const paysUs = tenant.brandWide && !(await isPartnerBilled(tenantId));
  return <SectionTabs tenantId={tenantId} data={shopPages({ tenant, scopes, has, paysUs })} />;
}
