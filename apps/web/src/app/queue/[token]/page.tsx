import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ApiError } from "@/lib/api/errors";
import { createClient } from "@/lib/supabase/server";
import { PickupDisplayScreen } from "@/modules/pickup/display-screen";
import { DisplayParams } from "@/modules/pickup/schema";
import { getPickupDisplay } from "@/modules/pickup/server/pickup-service";

// Customer screen: no login. Keep the link out of search engines.
export const metadata: Metadata = { title: "เรียกคิวรับอาหาร", robots: { index: false, follow: false } };

export default function QueuePage({ params }: PageProps<"/queue/[token]">) {
  return (
    <Suspense fallback={<div className="min-h-dvh bg-stone-900" />}>
      <Queue params={params} />
    </Suspense>
  );
}

async function Queue({ params }: { params: PageProps<"/queue/[token]">["params"] }) {
  const parsed = DisplayParams.safeParse(await params);
  if (!parsed.success) notFound();
  const { token } = parsed.data;
  const initial = await getPickupDisplay(await createClient(), token).catch((err: unknown) => {
    if (err instanceof ApiError && err.status === 404) notFound();
    throw err;
  });
  return <PickupDisplayScreen token={token} initial={initial} />;
}
