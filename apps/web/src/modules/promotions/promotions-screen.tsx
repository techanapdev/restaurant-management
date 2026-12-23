"use client";
import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Badge, Button, Dialog, EmptyState, Tabs, useToast } from "@/components/ui";
import { PostsPanel } from "@/modules/member-area/posts-panel";
import { RewardsPanel } from "@/modules/member-area/rewards-panel";
import type { MemberAreaPage } from "@/modules/member-area/schema";
import type { TiersPage } from "@/modules/tiers/schema";
import { TiersPanel } from "@/modules/tiers/tiers-panel";
import { uploadImage } from "@/lib/images/upload";
import * as promoApi from "./api-client";
import { describeDiscount, promotionState, type Audience } from "./constants";
import type { Promotion, PromotionBody, PromotionsPage } from "./schema";
import { PromotionCard } from "./ui/promotion-card";
import { PromotionForm } from "./ui/promotion-form";
import { PromotionReportView } from "./ui/promotion-report";
import { ReferralSettings } from "./ui/referral-settings";

const TABS = ["promotions", "tiers", "rewards", "posts", "referral", "report"] as const;
type Tab = (typeof TABS)[number];
type Editing = { kind: "new"; audience?: Audience } | { kind: "edit"; promotion: Promotion } | null;

/** Brand: promotions, coupons, what members see in LINE, and the referral program, plus how they were used. */
export function PromotionsScreen({ tenantId, data, area, levels, now }: { tenantId: string; data: PromotionsPage; area: MemberAreaPage; levels: TiersPage; now: string }) {
  const router = useRouter();
  const toast = useToast();
  const asked = useSearchParams().get("tab");
  const [tab, setTab] = useState<Tab>(TABS.find((t) => t === asked) ?? "promotions");
  const { tiers } = levels;
  const [editing, setEditing] = useState<Editing>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(body: PromotionBody) {
    if (!editing) return;
    setBusy(true);
    setError(null);
    try {
      if (editing.kind === "edit") await promoApi.updatePromotion(editing.promotion.id, body);
      else await promoApi.createPromotion(tenantId, body);
      toast.success(editing.kind === "edit" ? "บันทึกโปรโมชันแล้ว" : "สร้างโปรโมชันแล้ว");
      setEditing(null);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "บันทึกไม่สำเร็จ");
    } finally {
      setBusy(false);
    }
  }

  const regular = data.promotions.filter((p) => p.audience === "code" || p.audience === "coupon");
  const referralPromos = data.promotions.filter((p) => p.audience.startsWith("referral"));
  const open = (e: Editing) => { setError(null); setEditing(e); };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tabs label="ส่วนของหน้า" value={tab} onChange={setTab} options={[
          { value: "promotions", label: "โปรโมชัน" },
          { value: "tiers", label: "ระดับสมาชิก" },
          { value: "rewards", label: "แลกแต้ม" },
          { value: "posts", label: "ข่าวถึงสมาชิก" },
          { value: "referral", label: "ชวนเพื่อน" },
          { value: "report", label: "รายงานการใช้" },
        ]} />
        {tab === "promotions" && <Button onClick={() => open({ kind: "new" })}>สร้างโปรโมชัน</Button>}
      </div>

      {tab === "promotions" && (regular.length === 0 ? (
        <EmptyState title="ยังไม่มีโปรโมชัน" icon="receipt"
          action={<Button onClick={() => open({ kind: "new" })}>สร้างโปรโมชันแรก</Button>}>
          สร้างโค้ดส่วนลดให้ลูกค้าพิมพ์ที่หน้าชำระเงิน หรือออกคูปองใช้ครั้งเดียวแจกลูกค้า
        </EmptyState>
      ) : (
        <ul className="space-y-4">
          {regular.map((p) => (
            <li key={p.id}><PromotionCard promotion={p} branches={data.branches} tiers={tiers} onEdit={() => open({ kind: "edit", promotion: p })} /></li>
          ))}
        </ul>
      ))}

      {tab === "tiers" && (
        <TiersPanel tenantId={tenantId} data={levels} onNewCoupon={() => open({ kind: "new", audience: "coupon" })}
          coupons={regular.filter((p) => p.audience === "coupon").map((p) => ({ id: p.id, name: p.name, offer: describeDiscount(p) }))} />
      )}

      {tab === "rewards" && (
        <RewardsPanel tenantId={tenantId} rewards={area.rewards} onNewCoupon={() => open({ kind: "new", audience: "coupon" })}
          coupons={regular.filter((p) => p.audience === "coupon").map((p) => ({
            id: p.id, name: p.name, offer: [describeDiscount(p), p.minTierId && `ระดับ ${tiers.find((t) => t.id === p.minTierId)?.name} ขึ้นไป`].filter(Boolean).join(" · "), usable: ["active", "scheduled"].includes(promotionState(p)),
          }))} />
      )}

      {tab === "posts" && <PostsPanel tenantId={tenantId} posts={area.posts} menuItems={area.menuItems} tiers={tiers} now={now} />}

      {tab === "referral" && (
        <ReferralSettings tenantId={tenantId} initial={data.referral} promotions={referralPromos} branches={data.branches}
          onCreate={(audience) => open({ kind: "new", audience })}
          onEdit={(p) => open({ kind: "edit", promotion: p })} />
      )}

      {tab === "report" && <PromotionReportView tenantId={tenantId} />}

      <Dialog open={editing !== null} onClose={() => !busy && setEditing(null)} size="lg"
        title={editing?.kind === "edit" ? "แก้ไขโปรโมชัน" : "สร้างโปรโมชัน"}
        description={editing?.kind === "edit" && editing.promotion.uses > 0
          ? <Badge tone="warn">ใช้ไปแล้ว {editing.promotion.uses} ครั้ง การแก้มีผลกับบิลต่อจากนี้</Badge> : undefined}>
        {editing && (
          <PromotionForm key={editing.kind === "edit" ? editing.promotion.id : `new-${editing.audience ?? ""}`}
            branches={data.branches} tiers={tiers} initial={editing.kind === "edit" ? editing.promotion : undefined}
            audience={editing.kind === "new" ? editing.audience : undefined}
            uploadPicture={(file) => uploadImage(file, "promotion", { tenantId })}
            busy={busy} error={error} onSubmit={(b) => void save(b)} onCancel={() => setEditing(null)} />
        )}
      </Dialog>
    </div>
  );
}
