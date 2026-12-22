import { Suspense } from "react";
import type { Metadata } from "next";
import { can } from "@rm/platform/rbac";
import { Skeleton, PageHeader } from "@/components/ui";
import { getAccess, requirePermission } from "@/lib/dal";
import { createClient } from "@/lib/supabase/server";
import { listCustomers } from "@/modules/members/server/members-service";
import { CustomerList } from "@/modules/members/ui/customer-list";

export const metadata: Metadata = { title: "ลูกค้า" };

type Props = PageProps<"/t/[tenantId]/members">;

export default function MembersPage({ params }: Props) {
  return (
    <>
      <PageHeader title="ลูกค้า" />
      <Suspense fallback={<Skeleton className="h-96" />}>
        <Members params={params} />
      </Suspense>
    </>
  );
}

async function Members({ params }: { params: Props["params"] }) {
  const { tenantId } = await params;
  await requirePermission("member.read", { tenantId });
  const { scopes } = await getAccess();
  return (
    <CustomerList customers={await listCustomers(await createClient(), tenantId)}
      canAdjust={can(scopes, "member.manage", { tenantId })} />
  );
}
