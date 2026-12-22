import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { todayIn } from "@rm/platform/staff-transfers";
import { PageHeader } from "@/components/ui";
import { getAccess } from "@/lib/dal";
import { createClient } from "@/lib/supabase/server";
import { StaffTransfersScreen, TransfersSkeleton } from "@/modules/staff-transfers/staff-transfers-screen";
import { getStaffTransfers } from "@/modules/staff-transfers/server/staff-transfers-service";

export const metadata: Metadata = { title: "ย้าย / ยืมตัวพนักงาน" };

type Props = PageProps<"/t/[tenantId]/staff-transfers">;

/** Who may open it: anyone who sees, lends or borrows staff at some branch of this shop. */
const PAGE_PERMS = ["staff.read", "staff.loan", "staff.transfer.request", "staff.transfer.approve"];

export default function StaffTransfersPage({ params }: Props) {
  return (
    <>
      <PageHeader title="ย้าย / ยืมตัวพนักงาน" description="ส่งพนักงานไปช่วยสาขาอื่นชั่วคราว หรือย้ายสาขาถาวร สาขาที่รับเป็นคนอนุมัติ" />
      <Suspense fallback={<TransfersSkeleton />}>
        <Transfers params={params} />
      </Suspense>
    </>
  );
}

async function Transfers({ params }: { params: Props["params"] }) {
  const { tenantId } = await params;
  const { scopes } = await getAccess();
  // Branch managers hold these per branch, so any scope in this shop counts (the database filters rows).
  if (!scopes.some((s) => s.tenant_id === tenantId && s.permissions.some((p) => PAGE_PERMS.includes(p)))) notFound();
  const initial = await getStaffTransfers(await createClient(), tenantId).catch((err: unknown) => {
    console.error(JSON.stringify({ level: "error", event: "staff_transfers_load_failed", error: String(err) }));
    return null; // the screen shows a retry
  });
  return <StaffTransfersScreen tenantId={tenantId} today={todayIn("Asia/Bangkok")} initial={initial} />;
}
