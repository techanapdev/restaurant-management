import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { LinkButton, PageHeader, Skeleton } from "@/components/ui";
import { getAccess } from "@/lib/dal";
import { createClient } from "@/lib/supabase/server";
import { platformFinance } from "@/modules/finance/server/finance-service";
import { FinanceView } from "@/modules/finance/ui/finance-view";

export const metadata: Metadata = { title: "การเงิน" };

export default function FinancePage() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <PageHeader title="การเงิน" description="รายได้จากค่าแพ็กเกจ รอบจ่าย และเงินที่คาดว่าจะเข้า"
        actions={<LinkButton href="/admin" size="sm">กลับภาพรวม</LinkButton>} />
      <Suspense fallback={<div className="space-y-6"><Skeleton className="h-28" /><Skeleton className="h-96" /></div>}>
        <Finance />
      </Suspense>
    </div>
  );
}

async function Finance() {
  const { platformRole } = await getAccess();
  if (platformRole !== "admin") notFound();
  const finance = await platformFinance(await createClient());
  return (
    <>
      {/* The code accepts Omise test keys only (isTestKeys); remove with that rule. */}
      <p className="mb-6 border-l-2 border-amber-500 bg-amber-50 px-4 py-3 text-sm text-amber-900">
        ระบบรับชำระเงินยังเป็นโหมดทดสอบ ยอดที่ “รับแล้ว” ในหน้านี้จึงไม่ใช่เงินจริง
      </p>
      <FinanceView f={finance} />
    </>
  );
}
