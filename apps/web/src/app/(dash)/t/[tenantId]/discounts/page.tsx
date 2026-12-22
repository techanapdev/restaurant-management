import { Suspense } from "react";
import type { Metadata } from "next";
import { can } from "@rm/platform/rbac";
import { Skeleton } from "@/components/ui";
import { getAccess, requirePermission } from "@/lib/dal";
import { createClient } from "@/lib/supabase/server";
import { DiscountSettingsScreen } from "@/modules/discounts/discount-settings-screen";
import { getDiscountSettings } from "@/modules/discounts/server/discounts-service";

export const metadata: Metadata = { title: "ส่วนลดและแต้ม" };

type Props = PageProps<"/t/[tenantId]/discounts">;

export default function DiscountsPage({ params }: Props) {
  return (
    <>
      <h1 className="mb-4 text-xl font-semibold">ส่วนลดและแต้มสะสม</h1>
      <Suspense fallback={<Skeleton className="h-96" />}>
        <Discounts params={params} />
      </Suspense>
    </>
  );
}

async function Discounts({ params }: { params: Props["params"] }) {
  const { tenantId } = await params;
  await requirePermission("bill.read", { tenantId });
  const { scopes } = await getAccess();
  const data = await getDiscountSettings(await createClient(), tenantId, {
    presets: can(scopes, "promo.manage", { tenantId }),
    loyalty: can(scopes, "member.manage", { tenantId }),
  });
  return <DiscountSettingsScreen tenantId={tenantId} data={data} />;
}
