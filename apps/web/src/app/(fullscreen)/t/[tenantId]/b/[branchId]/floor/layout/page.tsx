import { Suspense } from "react";
import type { Metadata } from "next";
import { Skeleton } from "@/components/ui";
import { requirePermission } from "@/lib/dal";
import { LayoutEditorScreen } from "@/modules/floor/layout-editor-screen";

export const metadata: Metadata = { title: "แก้ผังร้าน" };

type Props = PageProps<"/t/[tenantId]/b/[branchId]/floor/layout">;

export default function FloorLayoutPage({ params }: Props) {
  return (
    <Suspense fallback={<Skeleton className="m-6 h-[80vh]" />}>
      <Editor params={params} />
    </Suspense>
  );
}

async function Editor({ params }: { params: Props["params"] }) {
  const { tenantId, branchId } = await params;
  await requirePermission("table.manage", { tenantId, branchId });
  return <LayoutEditorScreen tenantId={tenantId} branchId={branchId} />;
}
