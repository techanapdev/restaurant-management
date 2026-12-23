import { Suspense } from "react";
import type { Metadata } from "next";
import { LinkButton, PageHeader, Skeleton } from "@/components/ui";
import { requirePlatformAdmin } from "@/lib/dal";
import { createClient } from "@/lib/supabase/server";
import { PlansScreen } from "@/modules/plans/plans-screen";
import { listAdminPlans } from "@/modules/plans/server/plan-service";

export const metadata: Metadata = { title: "แพ็กเกจ" };

export default function PlansPage() {
  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <PageHeader title="แพ็กเกจ" description="ราคา จำนวนสาขา และฟีเจอร์ที่ขาย ถ้าเป็นดีลของร้านเดียว ให้กดชื่อร้านที่หน้าภาพรวม"
        actions={<LinkButton href="/admin" size="sm">กลับภาพรวม</LinkButton>} />
      <Suspense fallback={<Skeleton className="h-96" />}>
        <Plans />
      </Suspense>
    </div>
  );
}

async function Plans() {
  await requirePlatformAdmin();
  return <PlansScreen plans={await listAdminPlans(await createClient())} />;
}
