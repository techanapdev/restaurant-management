import { Suspense } from "react";
import type { Metadata } from "next";
import { Skeleton } from "@/components/ui";
import { rows } from "@/lib/api/route";
import { requirePermission } from "@/lib/dal";
import { createClient } from "@/lib/supabase/server";
import { CustomerViewScreen } from "@/modules/customer-view/customer-view-screen";
import { SAMPLE_POINTS } from "@/modules/line/schema";
import { getLiffShop } from "@/modules/line/server/member-service";

export const metadata: Metadata = { title: "มุมมองลูกค้า" };

type Props = PageProps<"/t/[tenantId]/b/[branchId]/customer-view">;

export default function CustomerViewPage({ params }: Props) {
  return (
    <Suspense fallback={<Skeleton className="h-[70vh]" />}>
      <View params={params} />
    </Suspense>
  );
}

async function View({ params }: { params: Props["params"] }) {
  const { tenantId, branchId } = await params;
  await requirePermission("branch.settings", { tenantId, branchId });
  const db = await createClient();
  const [tables, seated, shop] = await Promise.all([
    db.from("dining_tables").select("id, label").eq("branch_id", branchId).eq("active", true).then(rows),
    db.from("table_session_tables").select("table_id, table_sessions!inner(branch_id, status)").eq("table_sessions.branch_id", branchId)
      .in("table_sessions.status", ["open", "billing"]).then(rows),
    getLiffShop(db, tenantId),
  ]);
  const busy = new Set(seated.map((s) => s.table_id));
  return (
    <CustomerViewScreen tenantId={tenantId} branchId={branchId} lineReady={shop !== null} samplePoints={SAMPLE_POINTS}
      tables={tables.map((t) => ({ ...t, seated: busy.has(t.id) })).sort((a, b) => a.label.localeCompare(b.label, "th", { numeric: true }))} />
  );
}
