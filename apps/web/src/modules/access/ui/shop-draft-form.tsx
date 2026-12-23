"use client";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/ui";
import * as accessApi from "../api-client";
import type { ShopDraft, ShopTemplate } from "../schema";
import { CreateShopForm } from "./create-shop-form";

export interface ShopFormOptions {
  templates: ShopTemplate[];
  plans: Array<{ key: string; name: string; published: boolean }>;
  sellAs: Array<{ id: string | null; name: string }>;
}

/** The draft of an accepted request: keep editing it, or confirm and create the shop. */
export function ShopDraftForm({ draft, ...options }: ShopFormOptions & { draft: ShopDraft }) {
  const router = useRouter();
  const toast = useToast();
  return (
    <CreateShopForm key={draft.updatedAt} {...options} initial={draft}
      onSave={async (body) => {
        await accessApi.saveShopDraft(draft.requestId, body);
        toast.success("บันทึกร่างแล้ว");
        router.refresh();
      }}
      onCreate={async (body) => {
        const created = await accessApi.createShop({ ...body, requestId: draft.requestId });
        toast.success("สร้างร้านแล้ว คัดลอกลิงก์เชิญส่งให้เจ้าของร้านได้เลย");
        router.refresh();
        return created;
      }} />
  );
}
