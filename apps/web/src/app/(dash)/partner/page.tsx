import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { LinkButton, PageHeader, Skeleton } from "@/components/ui";
import { getAccess } from "@/lib/dal";
import { createClient } from "@/lib/supabase/server";
import { PartnerHomeScreen } from "@/modules/partner-home/partner-home-screen";
import { getPartnerHome } from "@/modules/partner-home/server/partner-home-service";

export const metadata: Metadata = { title: "ภาพรวมพาร์ตเนอร์" };

export default function PartnerPage() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <PageHeader title="ภาพรวมพาร์ตเนอร์" description="ร้านที่ดูแล รอบบิล และร้านที่ควรติดต่อ" actions={<LinkButton href="/setup" size="sm">เปิดและตั้งค่าร้าน</LinkButton>} />
      <Suspense fallback={<div className="space-y-6"><Skeleton className="h-28" /><Skeleton className="h-96" /></div>}>
        <Home />
      </Suspense>
    </div>
  );
}

async function Home() {
  const { partners } = await getAccess();
  if (partners.length === 0) notFound();
  const home = await getPartnerHome(await createClient());
  return (
    <div className="space-y-12">
      {home.partners.map((p) => <PartnerHomeScreen key={p.id} partner={p} today={home.today} titled={home.partners.length > 1} />)}
    </div>
  );
}
