import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Skeleton } from "@/components/ui";
import { requirePermission } from "@/lib/dal";
import { createClient } from "@/lib/supabase/server";
import { MenuPreview } from "@/modules/customer-view/menu-preview";
import { PageParams, TableQuery } from "@/modules/customer-view/schema";
import { MemberPreview } from "@/modules/line/member-preview";
import { previewMember } from "@/modules/line/server/member-service";
import { BookingScreen } from "@/modules/reservations/booking-screen";
import { bookingBranchName } from "@/modules/reservations/server/booking-service";

// Shown in the frame on "มุมมองลูกค้า": the customer pages themselves, unable to change anything.
export const metadata: Metadata = { title: "ตัวอย่างหน้าลูกค้า", robots: { index: false, follow: false } };

type Props = PageProps<"/t/[tenantId]/b/[branchId]/customer-view/[page]">;

export default function CustomerPreviewPage({ params, searchParams }: Props) {
  return (
    <Suspense fallback={<Skeleton className="m-4 h-[80vh]" />}>
      <Preview params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Preview({ params, searchParams }: Pick<Props, "params" | "searchParams">) {
  const parsed = PageParams.safeParse(await params);
  if (!parsed.success) notFound();
  const { tenantId, branchId, page } = parsed.data;
  await requirePermission("branch.settings", { tenantId, branchId });

  if (page === "menu") {
    const query = TableQuery.safeParse(await searchParams);
    if (!query.success) notFound();
    return <MenuPreview branchId={branchId} tableId={query.data.tableId} />;
  }
  if (page === "booking") {
    const name = await bookingBranchName(branchId);
    if (!name) notFound();
    return <BookingScreen branchId={branchId} branchName={name} memberOf={null} preview />;
  }
  const { shop, member } = await previewMember(await createClient(), branchId);
  if (!shop) notFound();
  return <MemberPreview tenantId={tenantId} shop={shop} member={member} bookingBase={`/t/${tenantId}/b`} />;
}
