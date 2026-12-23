"use client";
import { useRouter } from "next/navigation";
import { Panel } from "@/components/ui";
import * as accessApi from "@/modules/access/api-client";
import type { ShopTemplate } from "@/modules/access/schema";
import { CreateShopForm } from "@/modules/access/ui/create-shop-form";
import type { ShopDraft } from "@rm/platform/requests";

/** Opens the shop from what the customer already typed; nothing is created until staff press the button. */
export function OpenShopPanel({ requestId, draft, templates, plans, sellAs }: {
  requestId: string;
  draft: ShopDraft;
  templates: ShopTemplate[];
  plans: Array<{ key: string; name: string }>;
  sellAs: Array<{ id: string | null; name: string }>;
}) {
  const router = useRouter();
  return (
    <Panel title="เปิดร้านจากข้อมูลนี้" description="เติมจากที่ลูกค้ากรอกไว้แล้ว ตรวจและแก้ได้ก่อนกดสร้าง เลือกประเภทร้านเอง เพราะฟอร์มหน้าเว็บไม่ได้ถาม">
      <CreateShopForm templates={templates} plans={plans} sellAs={sellAs} initial={draft} onCreate={async (body) => {
        const created = await accessApi.createShop({ ...body, requestId });
        router.refresh();
        return created;
      }} />
    </Panel>
  );
}
