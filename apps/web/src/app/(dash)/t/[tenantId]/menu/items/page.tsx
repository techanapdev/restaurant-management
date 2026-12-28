import { Suspense } from "react";
import type { Metadata } from "next";
import { Skeleton, PageHeader } from "@/components/ui";
import { PageTour } from "@/components/tour/page-tour";
import { requirePermission } from "@/lib/dal";
import { createClient } from "@/lib/supabase/server";
import { MenuItemsScreen } from "@/modules/menu/menu-items-screen";
import { getMenuEditor } from "@/modules/menu/server/menu-editor-service";

export const metadata: Metadata = { title: "เมนูและราคา" };

type Props = PageProps<"/t/[tenantId]/menu/items">;

export default function MenuItemsPage({ params }: Props) {
  return (
    <>
      <PageHeader title="เมนูและราคา" description="ราคาทานที่ร้านเป็นราคาหลัก ตั้งราคากลับบ้านและเดลิเวอรีแยกได้ทีละเมนู ใช้กับทุกสาขา" actions={<PageTour screen="menu-items" />} />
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
  return <MenuItemsScreen tenantId={tenantId} data={data} />;
}
