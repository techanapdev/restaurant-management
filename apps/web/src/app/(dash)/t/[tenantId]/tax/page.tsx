import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound, unstable_rethrow } from "next/navigation";
import { can } from "@rm/platform/rbac";
import { PageHeader } from "@/components/ui";
import { getAccess } from "@/lib/dal";
import { createClient } from "@/lib/supabase/server";
import type { TaxInfo } from "@/modules/tax-info/schema";
import { getTaxInfo } from "@/modules/tax-info/server/tax-info-service";
import { TaxInfoScreen, TaxInfoSkeleton } from "@/modules/tax-info/tax-info-screen";

export const metadata: Metadata = { title: "ข้อมูลภาษี" };

type Props = PageProps<"/t/[tenantId]/tax">;

export default function TaxInfoPage({ params }: Props) {
  return (
    <>
      <PageHeader title="ข้อมูลภาษี" description="การจด VAT และข้อมูลร้านที่พิมพ์ในใบกำกับภาษีเต็มรูป" />
      <Suspense fallback={<TaxInfoSkeleton />}>
        <Tax params={params} />
      </Suspense>
    </>
  );
}

async function Tax({ params }: { params: Props["params"] }) {
  const { tenantId } = await params;
  const { scopes } = await getAccess();
  if (!can(scopes, "tenant.update", { tenantId }) && !can(scopes, "settings.manage", { tenantId })) notFound();
  let initial: TaxInfo | null = null;
  try {
    initial = await getTaxInfo(await createClient(), tenantId);
  } catch (err) {
    unstable_rethrow(err);
    console.error("tax page: load failed", err);
    // The screen shows the error with a retry.
  }
  return <TaxInfoScreen tenantId={tenantId} initial={initial} />;
}
