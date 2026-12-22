import { Suspense } from "react";
import type { Metadata } from "next";
import { Skeleton } from "@/components/ui";
import { requirePermission } from "@/lib/dal";
import { createClient } from "@/lib/supabase/server";
import { SupportAccessScreen } from "@/modules/access/support-access-screen";
import { listSupportAccess } from "@/modules/access/server/support-service";

export const metadata: Metadata = { title: "สิทธิ์ทีมเซตอัป" };

type Props = PageProps<"/t/[tenantId]/support">;

export default function SupportAccessPage({ params }: Props) {
  return (
    <>
      <h1 className="text-xl font-semibold">สิทธิ์ทีมเซตอัป</h1>
      <p className="mb-4 mt-1 text-sm text-stone-600">คนนอกร้านที่คุณให้เข้ามาช่วยตั้งค่า แต่ละครั้งใช้ได้ไม่เกิน 30 วัน</p>
      <Suspense fallback={<Skeleton className="h-64" />}>
        <Access params={params} />
      </Suspense>
    </>
  );
}

async function Access({ params }: { params: Props["params"] }) {
  const { tenantId } = await params;
  await requirePermission("support.grant", { tenantId });
  return <SupportAccessScreen tenantId={tenantId} initial={await listSupportAccess(await createClient(), tenantId)} />;
}
