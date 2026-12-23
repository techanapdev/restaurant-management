import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { LinkButton, PageHeader, Panel, Skeleton } from "@/components/ui";
import { requireRequestHandler } from "@/lib/dal";
import { Id } from "@/lib/schemas";
import { createClient } from "@/lib/supabase/server";
import { invitationPath } from "@/modules/access/invitation-path";
import { listMySetupShops, listPlans, listShopTemplates } from "@/modules/access/server/setup-service";
import { CopyLink } from "@/modules/access/ui/copy-link";
import { draftFrom } from "@rm/platform/requests";
import { getRequest } from "@/modules/requests/server/requests-service";
import { OpenShopPanel } from "@/modules/requests/ui/open-shop-panel";
import { RequestPanel } from "@/modules/requests/ui/request-panel";

export const metadata: Metadata = { title: "คำขอจากร้าน" };

type Props = PageProps<"/requests/[requestId]">;

export default function RequestPage({ params }: Props) {
  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <Suspense fallback={<Skeleton className="h-96" />}>
        <Detail params={params} />
      </Suspense>
    </div>
  );
}

async function Detail({ params }: Pick<Props, "params">) {
  const { requestId } = await params;
  const { platformRole, partners } = await requireRequestHandler();
  if (!Id.safeParse(requestId).success) notFound();
  const db = await createClient();
  const request = await getRequest(db, requestId);
  if (!request) notFound();
  const canOpen = platformRole === "admin" && !request.fromShop && !request.openedTenantId;
  return (
    <div className="space-y-6">
      <PageHeader title={request.shopName} actions={<LinkButton href="/requests" size="sm">กลับไปรายการ</LinkButton>} />
      <RequestPanel key={request.updatedAt} request={request} />
      {request.openedTenantId && <Opened name={request.openedTenantName} invitation={await openInvitation(db, request.openedTenantId)} />}
      {canOpen && <OpenShop db={db} request={request} sellAs={[{ id: null, name: "ทีมเรา" }, ...partners]} />}
    </div>
  );
}

type Db = Awaited<ReturnType<typeof createClient>>;

/** The owner's invitation, while it is open and ours to pass on. */
const openInvitation = async (db: Db, tenantId: string) =>
  (await listMySetupShops(db)).find((s) => s.tenantId === tenantId && s.invitationStatus === "open")?.invitationToken ?? null;

function Opened({ name, invitation }: { name: string | null; invitation: string | null }) {
  return (
    <Panel title={`เปิดร้าน ${name ?? ""} แล้ว`} description={invitation ? "ส่งลิงก์นี้ให้เจ้าของร้านเพื่อรับร้าน ใช้ได้ 14 วัน" : undefined}
      action={<LinkButton href="/setup" size="sm">ร้านที่เซตอัป</LinkButton>}>
      {invitation ? <CopyLink path={invitationPath(invitation)} /> : <p className="text-sm text-stone-600">ดูสถานะคำเชิญและการตั้งค่าได้ที่ “ร้านที่เซตอัป”</p>}
    </Panel>
  );
}

async function OpenShop({ db, request, sellAs }: {
  db: Db;
  request: NonNullable<Awaited<ReturnType<typeof getRequest>>>;
  sellAs: Array<{ id: string | null; name: string }>;
}) {
  const [templates, plans] = await Promise.all([listShopTemplates(db), listPlans(db)]);
  return <OpenShopPanel requestId={request.id} draft={draftFrom(request, plans)} templates={templates} plans={plans} sellAs={sellAs} />;
}
