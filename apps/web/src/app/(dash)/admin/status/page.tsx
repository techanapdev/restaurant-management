import { Suspense } from "react";
import type { Metadata } from "next";
import { LinkButton, PageHeader, Skeleton } from "@/components/ui";
import { requirePlatformAdmin } from "@/lib/dal";
import { createClient } from "@/lib/supabase/server";
import { NoticesScreen } from "@/modules/status/notices-screen";
import { listNotices } from "@/modules/status/server/status-service";

export const metadata: Metadata = { title: "ประกาศสถานะ" };

export default function AdminStatusPage() {
  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
      <PageHeader title="ประกาศสถานะ" description="ขึ้นที่หน้า /status และหน้าสถานะของทุกสาขาทันที"
        actions={<><LinkButton href="/status" size="sm">ดูหน้าสถานะ</LinkButton><LinkButton href="/admin" size="sm">กลับภาพรวม</LinkButton></>} />
      <Suspense fallback={<Skeleton className="h-72" />}>
        <Notices />
      </Suspense>
    </div>
  );
}

async function Notices() {
  await requirePlatformAdmin();
  return <NoticesScreen notices={await listNotices(await createClient())} />;
}
