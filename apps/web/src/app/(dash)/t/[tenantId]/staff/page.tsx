import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/ui";
import { getAccess } from "@/lib/dal";
import { createClient } from "@/lib/supabase/server";
import { getStaffOverview } from "@/modules/staff/server/staff-service";
import { StaffScreen, StaffSkeleton } from "@/modules/staff/staff-screen";
import type { StaffOverview } from "@/modules/staff/schema";

export const metadata: Metadata = { title: "พนักงาน" };

type Props = PageProps<"/t/[tenantId]/staff">;

export default function StaffPage({ params }: Props) {
  return (
    <Suspense fallback={<><PageHeader title="พนักงาน" /><StaffSkeleton /></>}>
      <Staff params={params} />
    </Suspense>
  );
}

async function Staff({ params }: { params: Props["params"] }) {
  const { tenantId } = await params;
  // Owners and brand managers see the whole shop; branch and area managers their branches.
  const { scopes } = await getAccess();
  if (!scopes.some((s) => s.tenant_id === tenantId && s.permissions.includes("staff.manage"))) notFound();

  // A failed load still renders the page; the screen shows the error with a retry.
  let initial: StaffOverview | null = null;
  try {
    initial = await getStaffOverview(await createClient(), tenantId);
  } catch (err) {
    console.error(JSON.stringify({ level: "error", where: "staff page", error: err instanceof Error ? err.message : err }));
  }
  return <StaffScreen tenantId={tenantId} initial={initial} />;
}
