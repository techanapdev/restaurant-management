import { Suspense } from "react";
import type { Metadata } from "next";
import { can } from "@rm/platform/rbac";
import { Icon, Panel, Skeleton, PageHeader } from "@/components/ui";
import { getAccess, requirePermission } from "@/lib/dal";
import { createClient } from "@/lib/supabase/server";
import { MembersScreen } from "@/modules/members/members-screen";
import { MemberSearchBody } from "@/modules/members/schema";
import { listCustomers, memberOverview, tenantSlug } from "@/modules/members/server/members-service";
import { MemberSummary } from "@/modules/members/ui/member-summary";

export const metadata: Metadata = { title: "ลูกค้า" };

type Props = PageProps<"/t/[tenantId]/members">;

export default function MembersPage({ params }: Props) {
  return (
    <>
      <PageHeader title="ลูกค้า" />
      <Suspense fallback={<MembersSkeleton />}>
        <Members params={params} />
      </Suspense>
    </>
  );
}

function MembersSkeleton() {
  return (
    <div className="space-y-4">
      <Skeleton className="h-24" />
      <Skeleton className="h-96" />
    </div>
  );
}

async function Members({ params }: { params: Props["params"] }) {
  const { tenantId } = await params;
  await requirePermission("member.read", { tenantId });
  const { scopes } = await getAccess();
  const canManage = can(scopes, "member.manage", { tenantId });
  const db = await createClient();
  const [customers, overview, slug] = await Promise.all([listCustomers(db, tenantId, MemberSearchBody.parse({})), memberOverview(db, tenantId, 30), canManage ? tenantSlug(db, tenantId) : null]);
  return (
    <div className="space-y-4">
      <MemberSummary overview={overview} />
      <MembersScreen tenantId={tenantId} initial={customers} tiers={overview.tiers} canManage={canManage}
        canSend={canManage && can(scopes, "promo.manage", { tenantId })} />
      {canManage && <PrivacyPanel slug={slug} />}
    </div>
  );
}

/** Where the owner finds the customer-facing notice and how to handle requests. */
function PrivacyPanel({ slug }: { slug: string | null }) {
  return (
    <Panel
      title="ข้อมูลส่วนตัวของลูกค้า"
      description="ลูกค้าขอสำเนาข้อมูลหรือขอให้ลบได้ ใช้ปุ่มเมนูท้ายแถวของสมาชิก ทุกคำขอบันทึกไว้ในประวัติการใช้งาน"
    >
      {slug ? (
        <a href={`/privacy/${slug}`} target="_blank" rel="noopener"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-brand-700 underline underline-offset-2 hover:text-brand-800">
          <Icon name="external" size={15} />เปิดประกาศความเป็นส่วนตัวที่ลูกค้าเห็น
        </a>
      ) : (
        <p className="text-sm text-stone-500">ยังเปิดหน้าประกาศไม่ได้ ลองโหลดหน้านี้ใหม่</p>
      )}
    </Panel>
  );
}
