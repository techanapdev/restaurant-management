import { Suspense } from "react";
import type { Metadata } from "next";
import { connection } from "next/server";
import { notFound } from "next/navigation";
import { Skeleton } from "@/components/ui";
import { createClient } from "@/lib/supabase/server";
import { LiffScreen } from "@/modules/line/liff-screen";
import { TenantParams } from "@/modules/line/schema";
import { getLiffShop } from "@/modules/line/server/member-service";

// The shop's LIFF endpoint: opened inside LINE, no login of ours (LINE verifies who it is).
export const metadata: Metadata = { title: "สมาชิก", robots: { index: false, follow: false } };

type Props = PageProps<"/liff/[tenantId]">;

export default function LiffPage({ params }: Props) {
  return (
    <Suspense fallback={<div className="mx-auto max-w-md space-y-4 px-4 pt-6"><Skeleton className="h-12" /><Skeleton className="h-56" /></div>}>
      <LiffMember params={params} />
    </Suspense>
  );
}

async function LiffMember({ params }: { params: Props["params"] }) {
  await connection();
  const parsed = TenantParams.safeParse(await params);
  if (!parsed.success) notFound();
  const shop = await getLiffShop(await createClient(), parsed.data.tenantId);
  if (!shop) notFound();
  return <LiffScreen tenantId={parsed.data.tenantId} shop={shop} />;
}
