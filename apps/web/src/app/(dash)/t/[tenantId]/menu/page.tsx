import { Suspense } from "react";
import { redirect } from "next/navigation";

/** Photos are part of each item now; old links and bookmarks still land somewhere useful. */
export default function MenuPage({ params }: PageProps<"/t/[tenantId]/menu">) {
  return <Suspense><ToItems params={params} /></Suspense>;
}

async function ToItems({ params }: Pick<PageProps<"/t/[tenantId]/menu">, "params">): Promise<never> {
  redirect(`/t/${(await params).tenantId}/menu/items`);
}
