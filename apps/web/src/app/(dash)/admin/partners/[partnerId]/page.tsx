import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { LinkButton, PageHeader, Skeleton } from "@/components/ui";
import { requirePlatformAdmin } from "@/lib/dal";
import { Id } from "@/lib/schemas";
import { createClient } from "@/lib/supabase/server";
import { PartnerScreen } from "@/modules/partners/partner-screen";
import { getPartner } from "@/modules/partners/server/partner-service";

export const metadata: Metadata = { title: "พาร์ตเนอร์" };

type Props = PageProps<"/admin/partners/[partnerId]">;

export default function PartnerPage({ params }: Props) {
  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <Suspense fallback={<Skeleton className="h-96" />}>
        <Partner params={params} />
      </Suspense>
    </div>
  );
}

async function Partner({ params }: Pick<Props, "params">) {
  await requirePlatformAdmin();
  const { partnerId } = await params;
  if (!Id.safeParse(partnerId).success) notFound();
  const partner = await getPartner(await createClient(), partnerId);
  if (!partner) notFound();
  return (
    <>
      <PageHeader title={partner.name} actions={<LinkButton href="/admin/partners" size="sm">พาร์ตเนอร์ทั้งหมด</LinkButton>} />
      <PartnerScreen partner={partner} />
    </>
  );
}
