import { Suspense } from "react";
import type { Metadata } from "next";
import { LinkButton, Skeleton, PageHeader } from "@/components/ui";
import { getAccess, requireSetupTeam } from "@/lib/dal";
import { createClient } from "@/lib/supabase/server";
import { contactChannels } from "@/modules/contact/server/contact-service";
import { ContactForm } from "@/modules/contact/ui/contact-form";
import { SetupShopsScreen } from "@/modules/access/setup-shops-screen";
import { listMySetupShops, listPlans, listShopDrafts, listShopTemplates } from "@/modules/access/server/setup-service";

export const metadata: Metadata = { title: "ร้านที่เซตอัป" };

export default function SetupPage() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <PageHeader title="ร้านที่เซตอัป" actions={<Suspense><RequestsLink /></Suspense>} />
      <Suspense fallback={<Skeleton className="h-96" />}>
        <Setup />
      </Suspense>
    </div>
 );
}

/** Phones have no header menu, so partners reach their requests from here. */
async function RequestsLink() {
  const { platformRole, partners } = await getAccess();
  if (platformRole !== "admin" && partners.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-2">
      {partners.length > 0 && <LinkButton href="/partner" size="sm">ภาพรวมพาร์ตเนอร์</LinkButton>}
      <LinkButton href="/requests" size="sm">คำขอจากร้าน</LinkButton>
    </div>
  );
}

async function Setup() {
  const { platformRole, partners } = await requireSetupTeam();
  const db = await createClient();
  const [shops, templates, plans, channels] = await Promise.all([
    listMySetupShops(db), listShopTemplates(db), listPlans(db), contactChannels(db),
  ]);
  const drafts = platformRole ? await listShopDrafts(db, plans) : [];
  const sellAs = [...(platformRole ? [{ id: null, name: "ทีมเรา" }] : []), ...partners];
  return (
    <div className="space-y-6">
      <SetupShopsScreen shops={shops} drafts={drafts} templates={templates} plans={plans} sellAs={sellAs} />
      {partners.map((p) => (
        <ContactForm key={p.id} partnerId={p.id} title={`ช่องทางติดต่อ ${p.name}`} channels={channels.find((c) => c.partnerId === p.id)} />
      ))}
    </div>
  );
}
