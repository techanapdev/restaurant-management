import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { LinkButton, PageHeader, Skeleton } from "@/components/ui";
import { getAccess } from "@/lib/dal";
import { LoadFailed } from "@/modules/dashboards/ui/load-failed";
import { listLeads } from "@/modules/leads/server/leads-service";
import { LeadList } from "@/modules/leads/ui/lead-list";

export const metadata: Metadata = { title: "ร้านที่ขอให้ติดต่อ" };

export default function LeadsPage() {
  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
      <PageHeader
        title="ร้านที่ขอให้ติดต่อ"
        description="จากฟอร์มหน้าเว็บ เก็บไว้ 1 ปีนับจากครั้งสุดท้ายที่เปลี่ยนสถานะ แล้วลบเอง"
        actions={<LinkButton href="/admin" variant="secondary" size="sm">กลับภาพรวม</LinkButton>}
      />
      <Suspense fallback={<Skeleton className="h-72" />}>
        <Leads />
      </Suspense>
    </div>
  );
}

async function Leads() {
  const { platformRole } = await getAccess();
  if (platformRole !== "admin") notFound();
  const leads = await listLeads().catch((err: unknown) => {
    console.error("admin leads: list failed", err instanceof Error ? err.message : err);
    return null;
  });
  return leads ? <LeadList leads={leads} /> : <LoadFailed what="รายชื่อร้านที่ขอให้ติดต่อ" />;
}
