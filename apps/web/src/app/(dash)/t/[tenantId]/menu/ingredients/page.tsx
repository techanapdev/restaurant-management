import { Suspense } from "react";
import type { Metadata } from "next";
import { PageHeader, Skeleton } from "@/components/ui";
import { requirePermission } from "@/lib/dal";
import { createClient } from "@/lib/supabase/server";
import { NotInPlan } from "@/modules/plans/server/not-in-plan";
import { planHas } from "@/modules/plans/server/plan-service";
import { IngredientsScreen } from "@/modules/stock/ingredients-screen";
import { getIngredientBook } from "@/modules/stock/server/stock-service";

export const metadata: Metadata = { title: "วัตถุดิบและสูตร" };

type Props = PageProps<"/t/[tenantId]/menu/ingredients">;

export default function IngredientsPage({ params }: Props) {
  return (
    <>
      <PageHeader title="วัตถุดิบและสูตร" description="บอกว่าแต่ละเมนูใช้อะไรเท่าไร ขายแล้วระบบตัดสต็อกของสาขาให้ ใช้สูตรเดียวกันทุกสาขา" />
      <Suspense fallback={<Skeleton className="h-96" />}>
        <Ingredients params={params} />
      </Suspense>
    </>
  );
}

async function Ingredients({ params }: { params: Props["params"] }) {
  const { tenantId } = await params;
  await requirePermission("stock.write", { tenantId });
  if (!(await planHas(tenantId, "stock"))) return <NotInPlan tenantId={tenantId} what="สต็อกและสูตรวัตถุดิบ" />;
  return <IngredientsScreen tenantId={tenantId} book={await getIngredientBook(await createClient(), tenantId)} />;
}
