import { Suspense } from "react";
import type { Metadata } from "next";
import { Skeleton } from "@/components/ui";
import { requirePermission } from "@/lib/dal";
import { createClient } from "@/lib/supabase/server";
import { PosAccessScreen } from "@/modules/pos-access/pos-access-screen";
import { getBranchPosAccess } from "@/modules/pos-access/server/pos-access-service";

export const metadata: Metadata = { title: "พนักงาน PIN และเครื่อง" };

type Props = PageProps<"/t/[tenantId]/b/[branchId]/pos-access">;

export default function PosAccessPage({ params }: Props) {
  return (
    <>
      <h1 className="text-xl font-semibold">พนักงาน PIN และเครื่อง</h1>
      <p className="mb-4 mt-1 text-sm text-stone-600">
        พนักงานที่ไม่มีอีเมลเข้า POS ด้วย PIN บนเครื่องของสาขา ใส่ PIN ผิด 5 ครั้งจะล็อก 5 นาที
      </p>
      <Suspense fallback={<Skeleton className="h-96" />}>
        <Access params={params} />
      </Suspense>
    </>
  );
}

async function Access({ params }: { params: Props["params"] }) {
  const { tenantId, branchId } = await params;
  await requirePermission("staff.manage", { tenantId, branchId });
  const access = await getBranchPosAccess(await createClient(), branchId);
  return <PosAccessScreen branchId={branchId} access={access} />;
}
