import { Suspense } from "react";
import type { Metadata } from "next";
import { PageHeader, Skeleton } from "@/components/ui";
import { requirePermission } from "@/lib/dal";
import { createClient } from "@/lib/supabase/server";
import { LoadFailed } from "@/modules/dashboards/ui/load-failed";
import { getMemberAreaPage } from "@/modules/member-area/server/member-area-service";
import { NotInPlan } from "@/modules/plans/server/not-in-plan";
import { planHas } from "@/modules/plans/server/plan-service";
import { getTiersPage } from "@/modules/tiers/server/tiers-service";
import { getPromotionsPage } from "@/modules/promotions/server/promotions-service";
import { PromotionsScreen } from "@/modules/promotions/promotions-screen";

export const metadata: Metadata = { title: "โปรโมชัน" };

type Props = PageProps<"/t/[tenantId]/promotions">;

export default function PromotionsPage({ params }: Props) {
  return (
    <>
      <PageHeader title="โปรโมชันและสมาชิก" description="โค้ดส่วนลด คูปอง ระดับสมาชิก แลกแต้ม ข่าวถึงสมาชิก และการชวนเพื่อน" />
      <Suspense fallback={<div className="space-y-4"><Skeleton className="h-10 w-72" /><Skeleton className="h-40" /><Skeleton className="h-40" /></div>}>
        <Promotions params={params} />
      </Suspense>
    </>
  );
}

async function Promotions({ params }: { params: Props["params"] }) {
  const { tenantId } = await params;
  await requirePermission("promo.manage", { tenantId });
  const db = await createClient();
  const data = await Promise.all([getPromotionsPage(db, tenantId), getMemberAreaPage(db, tenantId), getTiersPage(db, tenantId)]).catch((err: unknown) => {
    console.error("promotions: load failed", err instanceof Error ? err.message : err);
    return null;
  });
  if (!data) return <LoadFailed what="โปรโมชัน" />;
  return (
    <>
      {!(await planHas(db, tenantId, "promotions")) && (
        <NotInPlan tenantId={tenantId} what="โปรโมชันและคูปอง" still="สร้างหรือเปิดโปรโมชันใหม่ไม่ได้ ของที่เปิดอยู่และคูปองที่ลูกค้าถือยังใช้ได้" />
      )}
      <PromotionsScreen tenantId={tenantId} data={data[0]} area={data[1]} levels={data[2]} now={new Date().toISOString()} />
    </>
  );
}
