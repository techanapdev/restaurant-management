import { Suspense } from "react";
import type { Metadata } from "next";
import { LinkButton, PageHeader, Skeleton } from "@/components/ui";
import { requirePlatformAdmin } from "@/lib/dal";
import { createClient } from "@/lib/supabase/server";
import { PartnersScreen } from "@/modules/partners/partners-screen";
import { listPartners } from "@/modules/partners/server/partner-service";

export const metadata: Metadata = { title: "พาร์ตเนอร์" };

export default function PartnersPage() {
  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <PageHeader title="พาร์ตเนอร์" description="ทีมขายที่เปิดร้านให้ลูกค้า และช่วยตั้งค่าเมื่อเจ้าของร้านยินยอม"
        actions={<LinkButton href="/admin" size="sm">กลับภาพรวม</LinkButton>} />
      <Suspense fallback={<Skeleton className="h-96" />}>
        <Partners />
      </Suspense>
    </div>
  );
}

async function Partners() {
  await requirePlatformAdmin();
  return <PartnersScreen partners={await listPartners(await createClient())} />;
}
