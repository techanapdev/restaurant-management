import { Suspense } from "react";
import type { Metadata } from "next";
import { Skeleton } from "@/components/ui";
import { requirePermission } from "@/lib/dal";
import { createClient } from "@/lib/supabase/server";
import { BuffetPackagesScreen } from "@/modules/buffet/buffet-packages-screen";
import { getBuffetAdmin } from "@/modules/buffet/server/buffet-service";

export const metadata: Metadata = { title: "แพ็กเกจบุฟเฟต์" };

type Props = PageProps<"/t/[tenantId]/menu/buffets">;

export default function BuffetsPage({ params }: Props) {
  return (
    <>
      <h1 className="text-xl font-semibold">แพ็กเกจบุฟเฟต์</h1>
      <p className="mb-4 mt-1 text-sm text-stone-600">
        ตั้งราคาวันธรรมดาและเสาร์-อาทิตย์ ลิมิตจานต่อรอบสำหรับ QR ค่าอาหารเหลือ และให้แต่ละสาขาตั้งราคาเองได้
      </p>
      <Suspense fallback={<Skeleton className="h-96" />}>
        <Buffets params={params} />
      </Suspense>
    </>
  );
}

async function Buffets({ params }: { params: Props["params"] }) {
  const { tenantId } = await params;
  await requirePermission("menu.write", { tenantId });
  return <BuffetPackagesScreen tenantId={tenantId} data={await getBuffetAdmin(await createClient(), tenantId)} />;
}
