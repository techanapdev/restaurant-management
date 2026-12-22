import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { Skeleton } from "@/components/ui";
import { requirePermission } from "@/lib/dal";
import { createClient } from "@/lib/supabase/server";
import { ModifiersScreen } from "@/modules/menu/modifiers-screen";
import { listMenuItemRefs, listModifierGroups } from "@/modules/menu/server/modifier-service";

export const metadata: Metadata = { title: "ตัวเลือกเสริมเมนู" };

type Props = PageProps<"/t/[tenantId]/menu/modifiers">;

export default function ModifiersPage({ params }: Props) {
  return (
    <>
      <h1 className="text-xl font-semibold">ตัวเลือกเสริมเมนู</h1>
      <p className="mb-4 mt-1 text-sm text-stone-600">
        กลุ่มตัวเลือกใช้ซ้ำได้หลายเมนู ลูกค้าเลือกตอนสั่ง ราคาบวกเพิ่มเข้าบิล และใบครัวแสดงตัวเลือก
      </p>
      <Suspense fallback={<Skeleton className="h-96" />}>
        <Modifiers params={params} />
      </Suspense>
    </>
  );
}

async function Modifiers({ params }: { params: Props["params"] }) {
  const { tenantId } = await params;
  await requirePermission("menu.write", { tenantId });
  const db = await createClient();
  const [groups, items] = await Promise.all([listModifierGroups(db, tenantId), listMenuItemRefs(db, tenantId)]);
  return (
    <>
      <ModifiersScreen tenantId={tenantId} groups={groups} items={items} />
      <p className="mt-6 text-sm"><Link href={`/t/${tenantId}/menu`} className="text-amber-800 hover:underline">← รูปเมนู</Link></p>
    </>
  );
}
