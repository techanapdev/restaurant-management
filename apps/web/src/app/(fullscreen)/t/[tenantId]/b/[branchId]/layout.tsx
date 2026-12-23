import { Suspense } from "react";
import { can } from "@rm/platform/rbac";
import { getAccess, getUser } from "@/lib/dal";
import { OfflineCashKeeper } from "@/modules/offline-cash/offline-cash-keeper";

type Props = LayoutProps<"/t/[tenantId]/b/[branchId]">;

/** The branch's full-screen pages: people who take payments get their device ready for a lost connection. */
export default function BranchFullscreenLayout({ children, params }: Props) {
  return (
    <>
      {children}
      <Suspense fallback={null}>
        <Keeper params={params} />
      </Suspense>
    </>
  );
}

async function Keeper({ params }: { params: Props["params"] }) {
  const { tenantId, branchId } = await params;
  const [{ scopes }, user] = await Promise.all([getAccess(), getUser()]);
  if (!can(scopes, "bill.settle", { tenantId, branchId })) return null;
  return <OfflineCashKeeper userId={user.id} tenantId={tenantId} branchId={branchId} />;
}
