import { Suspense } from "react";
import type { Metadata } from "next";
import { Skeleton, PageHeader } from "@/components/ui";
import { requirePermission } from "@/lib/dal";
import { createClient } from "@/lib/supabase/server";
import { BuffetPackagesScreen } from "@/modules/buffet/buffet-packages-screen";
import { getBuffetAdmin } from "@/modules/buffet/server/buffet-service";

export const metadata: Metadata = { title: "แพ็กเกจบุฟเฟต์" };

type Props = PageProps<"/t/[tenantId]/menu/buffets">;

export default function BuffetsPage({ params }: Props) {
  return (
    <>
      <PageHeader title="แพ็กเกจบุฟเฟต์" description="ตั้งราคาวันธรรมดาและเสาร์-อาทิตย์ ลิมิตจานต่อรอบสำหรับ QR ค่าอาหารเหลือ และให้แต่ละสาขาตั้งราคาเองได้" />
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
