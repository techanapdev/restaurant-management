"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { EmptyState, Panel, useToast } from "@/components/ui";
import * as accessApi from "./api-client";
import type { SetupShop, ShopDraft, ShopTemplate } from "./schema";
import { AskAccessDialog } from "./ui/ask-access-dialog";
import { CreateShopForm } from "./ui/create-shop-form";
import { ReissueDialog } from "./ui/reissue-dialog";
import { ShopDraftList } from "./ui/shop-draft-list";
import { SetupShopRow } from "./ui/setup-shop-row";

/** The setup team's shops: create one, send the owner the link, then set it up once allowed. */
export function SetupShopsScreen({ shops, drafts, templates, plans, sellAs }: {
  shops: SetupShop[];
  drafts: ShopDraft[];
  templates: ShopTemplate[];
  plans: Array<{ key: string; name: string; published: boolean }>;
  sellAs: Array<{ id: string | null; name: string }>;
}) {
  const router = useRouter();
  const toast = useToast();
  const [open, setOpen] = useState<{ kind: "reissue" | "ask"; shop: SetupShop } | null>(null);
  const close = () => setOpen(null);
  const typeName = (t: string) => templates.find((x) => x.businessType === t)?.name ?? t;
  return (
    <div className="space-y-6">
      {drafts.length > 0 && <ShopDraftList drafts={drafts} templates={templates} plans={plans} sellAs={sellAs} />}
      <Panel title="สร้างร้านใหม่">
        <p className="mb-3 text-sm text-stone-600">
          ระบบสร้างร้าน สาขาแรก และลิงก์เชิญเจ้าของ ส่งลิงก์ให้เจ้าของทาง LINE หรืออีเมล เมื่อเจ้าของรับคำเชิญและกดยินยอม
          คุณจะเข้าไปตั้งค่าร้านได้ 30 วัน
        </p>
        <CreateShopForm templates={templates} plans={plans} sellAs={sellAs} onCreate={async (body) => {
          const created = await accessApi.createShop(body);
          router.refresh();
          return created;
        }} />
      </Panel>
      <Panel title="ร้านที่ดูแล">
        {shops.length === 0 ? <EmptyState icon="store" title="ยังไม่มีร้าน">ร้านที่สร้างจะขึ้นที่นี่ พร้อมลิงก์เชิญเจ้าของ</EmptyState> : (
          <ul className="divide-y divide-stone-100">
            {shops.map((s) => (
              <SetupShopRow key={s.tenantId} shop={s} typeName={typeName(s.businessType)}
                onReissue={() => setOpen({ kind: "reissue", shop: s })} onAsk={() => setOpen({ kind: "ask", shop: s })} />
            ))}
          </ul>
        )}
      </Panel>
      {open?.kind === "reissue" && (
        <ReissueDialog shop={open.shop} onClose={close} onReissue={async (email) => {
          const made = await accessApi.reissueOwnerInvitation(open.shop.tenantId, email);
          router.refresh();
          return made;
        }} />
      )}
      {open?.kind === "ask" && (
        <AskAccessDialog shop={open.shop} onClose={close} onAsk={async (body) => {
          await accessApi.askSupportAccess(open.shop.tenantId, body);
          toast.success("ส่งคำขอแล้ว รอเจ้าของร้านตอบ");
          close();
          router.refresh();
        }} />
      )}
    </div>
  );
}
