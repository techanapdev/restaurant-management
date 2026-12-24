import { Suspense } from "react";
import type { Metadata } from "next";
import { Skeleton, PageHeader } from "@/components/ui";
import { requirePermission } from "@/lib/dal";
import { createClient } from "@/lib/supabase/server";
import { SupportAccessScreen } from "@/modules/access/support-access-screen";
import { listSupportAccess, supportAccessOptions } from "@/modules/access/server/support-service";
import { OwnerImports } from "@/modules/imports/owner-imports";
import { listOwnerImports } from "@/modules/imports/server/import-service";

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
  const [list, options, imports] = await Promise.all([
    listSupportAccess(db, tenantId), supportAccessOptions(db, tenantId),
    // Only the shop's owner of record approves imports; anyone else on this page has none to answer.
    listOwnerImports(db, tenantId).catch((err: { code?: string }) => {
      if (err.code === "PT404") return [];
      throw err;
    }),
  ]);
  return (
    <>
      <OwnerImports tenantId={tenantId} initial={imports} />
      <SupportAccessScreen tenantId={tenantId} initial={list} initialOptions={options} />
    </>
  );
}
