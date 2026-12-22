import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { Skeleton } from "@/components/ui";
import { requirePermission } from "@/lib/dal";
import { createClient } from "@/lib/supabase/server";
import { MenuItemsScreen } from "@/modules/menu/menu-items-screen";
import { getMenuEditor } from "@/modules/menu/server/menu-editor-service";

export const metadata: Metadata = { title: "เมนูและราคา" };

type Props = PageProps<"/t/[tenantId]/menu/items">;

export default function MenuItemsPage({ params }: Props) {
  return (
    <>
      <h1 className="text-xl font-semibold">เมนูและราคา</h1>
      <p className="mb-4 mt-1 text-sm text-stone-600">
        ราคาทานที่ร้านเป็นราคาหลัก ตั้งราคากลับบ้านและเดลิเวอรีแยกได้ทีละเมนู ใช้กับทุกสาขา
      </p>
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
  return (
    <>
      <MenuItemsScreen tenantId={tenantId} data={data} />
      <nav className="mt-6 flex flex-wrap gap-4 text-sm">
        <Link href={`/t/${tenantId}/menu`} className="text-amber-800 hover:underline">รูปเมนู</Link>
        <Link href={`/t/${tenantId}/menu/modifiers`} className="text-amber-800 hover:underline">ตัวเลือกเสริม</Link>
      </nav>
    </>
  );
}
