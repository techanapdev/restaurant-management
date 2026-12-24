import { Suspense } from "react";
import type { Metadata } from "next";
import { can } from "@rm/platform/rbac";
import { PageHeader, Skeleton } from "@/components/ui";
import { getAccess, requirePermission } from "@/lib/dal";
import { createClient } from "@/lib/supabase/server";
import { NotInPlan } from "@/modules/plans/server/not-in-plan";
import { planHas } from "@/modules/plans/server/plan-service";
import { getStock } from "@/modules/stock/server/stock-service";
import { StockScreen } from "@/modules/stock/stock-screen";

export const metadata: Metadata = { title: "สต็อก" };

type Props = PageProps<"/t/[tenantId]/b/[branchId]/stock">;

export default function StockPage({ params }: Props) {
  return (
    <>
      <PageHeader title="สต็อก" description="ของที่เหลือในสาขานี้ ตัดเองตามสูตรเมื่อขาย ของที่ต้องซื้อขึ้นก่อน" />
      <Suspense fallback={<Skeleton className="h-96" />}>
        <Stock params={params} />
      </Suspense>
    </>
  );
}

async function Stock({ params }: { params: Props["params"] }) {
  const { tenantId, branchId } = await params;
  await requirePermission("stock.read", { tenantId, branchId });
  if (!(await planHas(tenantId, "stock"))) return <NotInPlan tenantId={tenantId} what="สต็อกและสูตรวัตถุดิบ" />;
  const [stock, { scopes }] = await Promise.all([getStock(await createClient(), branchId), getAccess()]);
  return <StockScreen branchId={branchId} stock={stock} recipesHref={can(scopes, "stock.write", { tenantId }) ? `/t/${tenantId}/menu/ingredients` : null} />;
}
