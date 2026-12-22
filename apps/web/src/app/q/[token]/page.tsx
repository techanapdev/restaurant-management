import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Skeleton } from "@/components/ui";
import { QrOrderScreen } from "@/modules/qr-order/qr-order-screen";
import { QrParams } from "@/modules/qr-order/schema";

// Customer page: no login. Keep table links out of search engines.
export const metadata: Metadata = { title: "สั่งอาหาร", robots: { index: false, follow: false } };

export default function QrOrderPage({ params }: PageProps<"/q/[token]">) {
  return (
    <Suspense fallback={<Skeleton className="m-4 h-[80vh]" />}>
      <QrOrder params={params} />
    </Suspense>
  );
}

async function QrOrder({ params }: { params: PageProps<"/q/[token]">["params"] }) {
  const parsed = QrParams.safeParse(await params);
  if (!parsed.success) notFound();
  return <QrOrderScreen token={parsed.data.token} />;
}
