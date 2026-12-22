import { Suspense } from "react";
import type { Metadata } from "next";
import { Skeleton } from "@/components/ui";
import { requireSetupTeam } from "@/lib/dal";
import { createClient } from "@/lib/supabase/server";
import { SetupShopsScreen } from "@/modules/access/setup-shops-screen";
import { listMySetupShops, listPlans, listShopTemplates } from "@/modules/access/server/setup-service";

export const metadata: Metadata = { title: "ร้านที่เซตอัป" };

export default function SetupPage() {
  return (
    <>
      <h1 className="mb-4 text-xl font-semibold">ร้านที่เซตอัป</h1>
      <Suspense fallback={<Skeleton className="h-96" />}>
        <Setup />
      </Suspense>
    </>
  );
}

async function Setup() {
  const { platformRole, partners } = await requireSetupTeam();
  const db = await createClient();
  const [shops, templates, plans] = await Promise.all([listMySetupShops(db), listShopTemplates(db), listPlans(db)]);
  const sellAs = [...(platformRole ? [{ id: null, name: "ทีมเรา" }] : []), ...partners];
  return <SetupShopsScreen shops={shops} templates={templates} plans={plans} sellAs={sellAs} />;
}
