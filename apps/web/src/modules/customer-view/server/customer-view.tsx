import "server-only";
import { rows } from "@/lib/api/route";
import { createClient } from "@/lib/supabase/server";
import { SAMPLE_POINTS } from "@/modules/line/schema";
import { getLiffShop } from "@/modules/line/server/member-service";
import type { Branding } from "@/modules/branding/schema";
import { CustomerViewScreen } from "../customer-view-screen";

/** The preview of one branch, for a page that has checked `branch.settings` there. */
export async function CustomerView({ tenantId, branchId, branches, branding }: {
  tenantId: string;
  branchId: string;
  branches?: Array<{ id: string; name: string }>;
  /** For those who may change the shop's pictures. */
  branding?: Branding | null;
}) {
  const db = await createClient();
  const [tables, seated, shop] = await Promise.all([
    db.from("dining_tables").select("id, label").eq("branch_id", branchId).eq("active", true).then(rows),
    db.from("table_session_tables").select("table_id, table_sessions!inner(branch_id, status)").eq("table_sessions.branch_id", branchId)
      .in("table_sessions.status", ["open", "billing"]).then(rows),
    getLiffShop(db, tenantId),
  ]);
  const busy = new Set(seated.map((s) => s.table_id));
  return (
    <CustomerViewScreen key={branchId} branding={branding} branches={branches} tenantId={tenantId} branchId={branchId} lineReady={shop !== null} samplePoints={SAMPLE_POINTS}
      tables={tables.map((t) => ({ ...t, seated: busy.has(t.id) })).sort((a, b) => a.label.localeCompare(b.label, "th", { numeric: true }))} />
  );
}
