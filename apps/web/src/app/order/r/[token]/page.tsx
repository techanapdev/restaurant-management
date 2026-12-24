import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Skeleton } from "@/components/ui";
import { PreorderStatusScreen } from "@/modules/preorder/preorder-status-screen";
import { TokenParams } from "@/modules/preorder/schema";

// The customer's own order link: private, never indexed.
export const metadata: Metadata = { title: "ออร์เดอร์ของคุณ", robots: { index: false, follow: false }, referrer: "no-referrer" };

type Props = PageProps<"/order/r/[token]">;

export default function PreorderStatusPage({ params }: Props) {
  return (
    <Suspense fallback={<div className="mx-auto max-w-md px-4 py-8"><Skeleton className="h-80" /></div>}>
      <Status params={params} />
    </Suspense>
  );
}

async function Status({ params }: { params: Props["params"] }) {
  const parsed = TokenParams.safeParse(await params);
  if (!parsed.success) notFound();
  return <PreorderStatusScreen token={parsed.data.token} />;
}
