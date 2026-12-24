import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Skeleton } from "@/components/ui";
import { PreorderScreen } from "@/modules/preorder/preorder-screen";
import { BranchParams } from "@/modules/preorder/schema";

// Customer page: no login. The shop shares this link; it stays out of search engines.
export const metadata: Metadata = { title: "สั่งล่วงหน้า", robots: { index: false, follow: false } };

type Props = PageProps<"/order/[branchId]">;

export default function OrderPage({ params }: Props) {
  return (
    <Suspense fallback={<Skeleton className="m-4 h-[80vh]" />}>
      <Order params={params} />
    </Suspense>
  );
}

async function Order({ params }: { params: Props["params"] }) {
  const parsed = BranchParams.safeParse(await params);
  if (!parsed.success) notFound();
  return <PreorderScreen branchId={parsed.data.branchId} />;
}
