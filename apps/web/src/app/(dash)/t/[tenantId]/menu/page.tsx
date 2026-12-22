import { Suspense } from "react";
import type { Metadata } from "next";
import { Skeleton } from "@/components/ui";
import { requirePermission } from "@/lib/dal";
import { createClient } from "@/lib/supabase/server";
import { MenuPhotosScreen } from "@/modules/menu/menu-photos-screen";
import { listMenuPhotos } from "@/modules/menu/server/menu-service";

export const metadata: Metadata = { title: "รูปเมนู" };

type Props = PageProps<"/t/[tenantId]/menu">;

export default function MenuPage({ params }: Props) {
  return (
    <>
      <h1 className="mb-4 text-xl font-semibold">รูปเมนู</h1>
      <Suspense fallback={<Skeleton className="h-96" />}>
        <Menu params={params} />
      </Suspense>
    </>
  );
}

async function Menu({ params }: { params: Props["params"] }) {
  const { tenantId } = await params;
  await requirePermission("menu.write", { tenantId });
  const items = await listMenuPhotos(await createClient(), tenantId);
  return <MenuPhotosScreen tenantId={tenantId} initialItems={items} />;
}
