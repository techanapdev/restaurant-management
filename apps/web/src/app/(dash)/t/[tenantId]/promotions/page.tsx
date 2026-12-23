import { Suspense } from "react";
import type { Metadata } from "next";
import { PageHeader, Skeleton } from "@/components/ui";
import { requirePermission } from "@/lib/dal";
import { createClient } from "@/lib/supabase/server";
import { LoadFailed } from "@/modules/dashboards/ui/load-failed";
import { getPromotionsPage } from "@/modules/promotions/server/promotions-service";
import { PromotionsScreen } from "@/modules/promotions/promotions-screen";

export const metadata: Metadata = { title: "โปรโมชัน" };

type Props = PageProps<"/t/[tenantId]/promotions">;

export default function PromotionsPage({ params }: Props) {
  return (
    <>
      <PageHeader title="โปรโมชันและชวนเพื่อน" description="โค้ดส่วนลด คูปอง และส่วนลดเมื่อสมาชิกชวนเพื่อน ใช้ที่หน้าชำระเงินทุกสาขา" />
      <Suspense fallback={<div className="space-y-4"><Skeleton className="h-10 w-72" /><Skeleton className="h-40" /><Skeleton className="h-40" /></div>}>
        <Promotions params={params} />
      </Suspense>
    </>
  );
}

async function Promotions({ params }: { params: Props["params"] }) {
  const { tenantId } = await params;
  await requirePermission("promo.manage", { tenantId });
  const data = await getPromotionsPage(await createClient(), tenantId).catch((err: unknown) => {
    console.error("promotions: load failed", err instanceof Error ? err.message : err);
    return null;
  });
  return data ? <PromotionsScreen tenantId={tenantId} data={data} /> : <LoadFailed what="โปรโมชัน" />;
}
