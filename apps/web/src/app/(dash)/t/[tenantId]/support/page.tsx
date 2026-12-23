import { Suspense } from "react";
import type { Metadata } from "next";
import { Skeleton, PageHeader } from "@/components/ui";
import { requirePermission } from "@/lib/dal";
import { createClient } from "@/lib/supabase/server";
import { SupportAccessScreen } from "@/modules/access/support-access-screen";
import { listSupportAccess, supportAccessOptions } from "@/modules/access/server/support-service";

export const metadata: Metadata = { title: "สิทธิ์ทีมเซตอัป" };

type Props = PageProps<"/t/[tenantId]/support">;

export default function SupportAccessPage({ params }: Props) {
  return (
    <>
      <PageHeader title="สิทธิ์ทีมเซตอัป" description="คนนอกร้านที่คุณให้เข้ามาช่วยตั้งค่า แต่ละครั้งใช้ได้ไม่เกิน 30 วัน" />
      <Suspense fallback={<Skeleton className="h-64" />}>
        <Access params={params} />
      </Suspense>
    </>
  );
}

async function Access({ params }: { params: Props["params"] }) {
  const { tenantId } = await params;
  await requirePermission("support.grant", { tenantId });
  const db = await createClient();
  const [list, options] = await Promise.all([listSupportAccess(db, tenantId), supportAccessOptions(db, tenantId)]);
  return <SupportAccessScreen tenantId={tenantId} initial={list} initialOptions={options} />;
}
