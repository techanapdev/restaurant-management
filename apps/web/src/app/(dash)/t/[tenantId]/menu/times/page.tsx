import { Suspense } from "react";
import type { Metadata } from "next";
import { Skeleton, PageHeader } from "@/components/ui";
import { requirePermission } from "@/lib/dal";
import { createClient } from "@/lib/supabase/server";
import { MenuTimesScreen } from "@/modules/menu/menu-times-screen";
import { getMenuEditor } from "@/modules/menu/server/menu-editor-service";

export const metadata: Metadata = { title: "เมนูตามเวลา" };

type Props = PageProps<"/t/[tenantId]/menu/times">;

export default function MenuTimesPage({ params }: Props) {
  return (
    <>
      <PageHeader title="เมนูตามเวลา" description="ให้บางหมวดหรือบางเมนูขายเฉพาะช่วงเวลา ใช้กับทุกสาขา" />
      <Suspense fallback={<Skeleton className="h-96" />}>
        <Items params={params} />
      </Suspense>
    </>
  );
}

async function Items({ params }: { params: Props["params"] }) {
  const { tenantId } = await params;
  await requirePermission("menu.write", { tenantId });
  const data = await getMenuEditor(await createClient(), tenantId);
  return <MenuTimesScreen tenantId={tenantId} data={data} />;
}
