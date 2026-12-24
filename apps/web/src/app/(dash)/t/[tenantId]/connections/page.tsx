import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { owns } from "@rm/platform/rbac";
import { PageHeader, Skeleton } from "@/components/ui";
import { getAccess, getReachableTenants } from "@/lib/dal";
import { SITE } from "@/lib/site";
import { createClient } from "@/lib/supabase/server";
import { getConnections } from "@/modules/connections/server/connection-service";
import { ConnectionsScreen } from "@/modules/connections/connections-screen";
import { LoadFailed } from "@/modules/dashboards/ui/load-failed";

export const metadata: Metadata = { title: "เชื่อมระบบอื่น" };

type Props = PageProps<"/t/[tenantId]/connections">;

export default function ConnectionsPage({ params }: Props) {
  return (
    <>
      <PageHeader title="เชื่อมระบบอื่น" description="ให้โปรแกรมบัญชี คลังข้อมูล หรือคู่ค้าดึงยอดขายจากร้าน รับแจ้งทันทีเมื่อบิลจ่ายครบ หรือถามเรื่องร้านผ่าน AI" />
      <Suspense fallback={<div className="space-y-6"><Skeleton className="h-52" /><Skeleton className="h-52" /><Skeleton className="h-72" /></div>}>
        <Connections params={params} />
      </Suspense>
    </>
  );
}

async function Connections({ params }: { params: Props["params"] }) {
  const { tenantId } = await params;
  const { scopes } = await getAccess();
  if (!owns(scopes, tenantId)) notFound();
  const db = await createClient();
  const loaded = await Promise.all([getConnections(db, tenantId), getReachableTenants()]).catch((err: unknown) => {
    console.error("connections: load failed", err instanceof Error ? err.message : err);
    return null;
  });
  if (!loaded) return <LoadFailed what="การเชื่อมต่อ" />;
  const [data, tenants] = loaded;
  const branches = tenants.find((t) => t.id === tenantId)?.branches ?? [];
  return <ConnectionsScreen tenantId={tenantId} data={data} branches={branches} siteUrl={SITE.url} />;
}
