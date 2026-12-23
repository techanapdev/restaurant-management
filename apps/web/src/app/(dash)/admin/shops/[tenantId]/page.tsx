import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { LinkButton, PageHeader, Skeleton } from "@/components/ui";
import { requirePlatformAdmin } from "@/lib/dal";
import { Id } from "@/lib/schemas";
import { createClient } from "@/lib/supabase/server";
import { getAdminShopTerms, listAdminPlans } from "@/modules/plans/server/plan-service";
import { ShopTermsScreen } from "@/modules/plans/shop-terms-screen";

export const metadata: Metadata = { title: "แพ็กเกจของร้าน" };

type Props = PageProps<"/admin/shops/[tenantId]">;

export default function ShopPage({ params }: Props) {
  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
      <Suspense fallback={<Skeleton className="h-96" />}>
        <Shop params={params} />
      </Suspense>
    </div>
  );
}

async function Shop({ params }: Pick<Props, "params">) {
  await requirePlatformAdmin();
  const { tenantId } = await params;
  if (!Id.safeParse(tenantId).success) notFound();
  const db = await createClient();
  const [shop, plans] = await Promise.all([getAdminShopTerms(db, tenantId), listAdminPlans(db)]);
  if (!shop) notFound();
  return (
    <>
      <PageHeader title={shop.name} description="แพ็กเกจและเงื่อนไขของร้านนี้"
        actions={<><LinkButton href="/admin/plans" size="sm">แพ็กเกจทั้งหมด</LinkButton><LinkButton href="/admin" size="sm">กลับภาพรวม</LinkButton></>} />
      <ShopTermsScreen shop={shop} plans={plans} />
    </>
  );
}
