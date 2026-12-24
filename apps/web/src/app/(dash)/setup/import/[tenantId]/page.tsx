import { Suspense } from "react";
import type { Metadata } from "next";
import { EmptyState, LinkButton, PageHeader, Skeleton } from "@/components/ui";
import { ApiError, fromDatabaseError } from "@/lib/api/errors";
import { requireSetupTeam } from "@/lib/dal";
import { date } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { ImportScreen } from "@/modules/imports/import-screen";
import { listImports } from "@/modules/imports/server/import-service";
import { importsReady } from "@/modules/imports/server/worker";

export const metadata: Metadata = { title: "นำเข้าข้อมูลจาก POS เดิม" };

type Props = PageProps<"/setup/import/[tenantId]">;

export default function ImportPage({ params }: Props) {
  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <Suspense fallback={<><PageHeader title="นำเข้าข้อมูลจาก POS เดิม" /><Skeleton className="h-96" /></>}>
        <Import params={params} />
      </Suspense>
    </div>
  );
}

async function Import({ params }: { params: Props["params"] }) {
  await requireSetupTeam();
  const { tenantId } = await params;
  const back = <LinkButton href="/setup" size="sm">ร้านที่เซตอัป</LinkButton>;
  const data = await listImports(await createClient(), tenantId).catch((err: { code?: string; message?: string }) => {
    const known = fromDatabaseError(err);
    if (known.status === 403 || known.status === 404) return known;
    throw err;
  });
  if (data instanceof ApiError) {
    return (
      <>
        <PageHeader title="นำเข้าข้อมูลจาก POS เดิม" actions={back} />
        <EmptyState icon="store" title={data.message}>ขอสิทธิ์เข้าร้านจากเจ้าของได้ที่หน้าร้านที่เซตอัป</EmptyState>
      </>
    );
  }
  return (
    <>
      <PageHeader title="นำเข้าข้อมูลจาก POS เดิม" description={`${data.shopName} · คุณเข้าร้านนี้ได้ถึง ${date(data.accessUntil)}`} actions={back} />
      {importsReady() ? <ImportScreen tenantId={tenantId} initial={data} /> : (
        <EmptyState icon="settings" title="ยังไม่เปิดใช้การนำเข้าผ่านหน้าเว็บ">ผู้ดูแลระบบต้องตั้งค่าตัวนำเข้าก่อน</EmptyState>
      )}
    </>
  );
}
