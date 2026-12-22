"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Badge, EmptyState, Panel } from "@/components/ui";
import { date } from "@/lib/format";
import * as accessApi from "./api-client";
import type { SetupShop, ShopTemplate } from "./schema";
import { invitationPath } from "./invitation-path";
import { CopyLink } from "./ui/copy-link";
import { CreateShopForm } from "./ui/create-shop-form";

const INVITE_TH = { open: "รอเจ้าของตอบรับ", accepted: "เจ้าของรับแล้ว", expired: "คำเชิญหมดอายุ" } as const;

/** The setup team's shops: create one, send the owner the link, then set it up once allowed. */
export function SetupShopsScreen({ shops, templates, plans, sellAs }: {
  shops: SetupShop[];
  templates: ShopTemplate[];
  plans: Array<{ key: string; name: string }>;
  sellAs: Array<{ id: string | null; name: string }>;
}) {
  const router = useRouter();
  const typeName = (t: string) => templates.find((x) => x.businessType === t)?.name ?? t;
  return (
    <div className="space-y-6">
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
      <Panel title="ร้านที่ฉันเซตอัป">
        {shops.length === 0 ? <EmptyState title="ยังไม่มีร้าน" /> : (
          <ul className="divide-y divide-stone-100">
            {shops.map((s) => (
              <li key={s.tenantId} className="flex flex-wrap items-center gap-3 py-3">
                <div className="min-w-0 flex-1">
                  <div className="font-medium">{s.tenantName}</div>
                  <div className="text-sm text-stone-500">{typeName(s.businessType)} · เจ้าของ {s.ownerEmail}</div>
                </div>
                <Badge tone={s.invitationStatus === "accepted" ? "success" : s.invitationStatus === "open" ? "warn" : "danger"}>
                  {INVITE_TH[s.invitationStatus]}
                </Badge>
                {s.invitationToken && s.invitationStatus === "open" && <CopyLink path={invitationPath(s.invitationToken)} />}
                {s.accessUntil ? (
                  <Link href={`/t/${s.tenantId}`} className="text-sm font-medium text-amber-800 hover:underline">
                    ตั้งค่าร้าน (ถึง {date(s.accessUntil)})
                  </Link>
                ) : s.invitationStatus === "accepted" && (
                  <span className="text-sm text-stone-500">ยังไม่มีสิทธิ์ ขอให้เจ้าของให้สิทธิ์</span>
                )}
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}
