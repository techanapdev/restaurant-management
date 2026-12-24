import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { LinkButton, PageHeader, Skeleton } from "@/components/ui";
import { getAccess } from "@/lib/dal";
import { createClient } from "@/lib/supabase/server";
import { ReceiptsScreen } from "@/modules/partner-home/receipts-screen";
import { receiptsHref } from "@/modules/partner-home/receipts-href";
import { ReceiptSearch } from "@/modules/partner-home/schema";
import { getIncome, listReceipts } from "@/modules/partner-home/server/partner-home-service";

export const metadata: Metadata = { title: "ประวัติรับเงิน" };
const PAGE_SIZE = 20;

export default function ReceiptsPage({ searchParams }: PageProps<"/partner/receipts">) {
  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <PageHeader title="ประวัติรับเงิน" description="เงินที่ทีมคุณบันทึกว่ารับจากร้านแล้ว ร้านไม่เห็นหน้านี้" actions={<LinkButton href="/partner" size="sm">กลับภาพรวม</LinkButton>} />
      <Suspense fallback={<div className="space-y-6"><Skeleton className="h-28" /><Skeleton className="h-96" /></div>}>
        <Receipts searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Receipts({ searchParams }: Pick<PageProps<"/partner/receipts">, "searchParams">) {
  const { partners } = await getAccess();
  const { partner: asked, shop, page } = ReceiptSearch.parse(await searchParams);
  const partner = asked ? partners.find((p) => p.id === asked) : partners[0];
  if (!partner) notFound();
  const db = await createClient();
  const [income, receipts] = await Promise.all([getIncome(db, partner.id, shop), listReceipts(db, partner.id, { shop, page, size: PAGE_SIZE })]);
  return (
    <>
      {partners.length > 1 && (
        <nav aria-label="พาร์ตเนอร์" className="mb-6 flex flex-wrap gap-2">
          {partners.map((p) => <LinkButton key={p.id} href={receiptsHref({ partner: p.id })} size="sm" variant={p.id === partner.id ? "primary" : "secondary"} aria-current={p.id === partner.id ? "page" : undefined}>{p.name}</LinkButton>)}
        </nav>
      )}
      <ReceiptsScreen key={`${partner.id}:${shop ?? ""}`} partnerId={partner.id} shop={shop} page={page} pageSize={PAGE_SIZE} income={income} receipts={receipts} />
    </>
  );
}
