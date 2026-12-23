"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button, ErrorNotice, Field, Input, Panel, Select, Switch, useToast } from "@/components/ui";
import * as promoApi from "../api-client";
import { describeDiscount, type Audience } from "../constants";
import type { Promotion, ReferralBody } from "../schema";
import { PromotionCard } from "./promotion-card";

/**
 * Members share a code (REF…); a new member who brings it gets the friend
 * discount on their first bill, and once that bill is paid the referrer gets a
 * reward coupon. Both are ordinary promotions of the referral types.
 */
export function ReferralSettings({ tenantId, initial, promotions, branches, onCreate, onEdit }: {
  tenantId: string;
  initial: ReferralBody;
  promotions: Promotion[];
  branches: ReadonlyArray<{ id: string; name: string }>;
  onCreate: (audience: Audience) => void;
  onEdit: (p: Promotion) => void;
}) {
  const router = useRouter();
  const toast = useToast();
  const [f, setF] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const friends = promotions.filter((p) => p.audience === "referral_friend");
  const rewards = promotions.filter((p) => p.audience === "referral_reward");
  const ready = Boolean(f.friendPromotionId && f.rewardPromotionId);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await promoApi.saveReferral(tenantId, f);
      toast.success(f.enabled ? "เปิดระบบชวนเพื่อนแล้ว" : "บันทึกแล้ว");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "บันทึกไม่สำเร็จ");
    } finally {
      setBusy(false);
    }
  }

  const option = (p: Promotion) => ({ value: p.id, label: `${p.name} · ${describeDiscount(p)}${p.active ? "" : " (ปิดอยู่)"}` });

  return (
    <div className="space-y-6">
      <Panel title="ระบบชวนเพื่อน" description="สมาชิกได้โค้ดของตัวเองที่หน้าชำระเงิน เพื่อนใหม่ใช้โค้ดได้กับบิลแรก คนชวนได้คูปองเมื่อเพื่อนจ่ายบิลแล้วเท่านั้น">
        <form onSubmit={save} className="space-y-5 p-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="ส่วนลดของเพื่อนใหม่" hint={friends.length === 0 ? "ยังไม่มีโปรโมชันประเภทนี้" : undefined}>
              <Select value={f.friendPromotionId ?? ""} onChange={(e) => setF({ ...f, friendPromotionId: e.target.value || null })}
                options={[{ value: "", label: "— เลือก —" }, ...friends.map(option)]} />
            </Field>
            <Field label="รางวัลของคนชวน (คูปอง 1 ใบต่อเพื่อน 1 คน)" hint={rewards.length === 0 ? "ยังไม่มีโปรโมชันประเภทนี้" : undefined}>
              <Select value={f.rewardPromotionId ?? ""} onChange={(e) => setF({ ...f, rewardPromotionId: e.target.value || null })}
                options={[{ value: "", label: "— เลือก —" }, ...rewards.map(option)]} />
            </Field>
            <Field label="เพื่อนต้องสมัครสมาชิกมาไม่เกิน (วัน)" hint="กันการใช้โค้ดกับสมาชิกเก่า">
              <Input type="number" inputMode="numeric" min={1} max={365} value={f.newMemberDays}
                onChange={(e) => setF({ ...f, newMemberDays: Math.trunc(Number(e.target.value)) })} />
            </Field>
            <Field label="รางวัลสูงสุดต่อคนชวนต่อเดือน" hint="เกินนี้ยังนับการชวน แต่ไม่ออกคูปอง">
              <Input type="number" inputMode="numeric" min={1} max={100} value={f.monthlyRewardCap}
                onChange={(e) => setF({ ...f, monthlyRewardCap: Math.trunc(Number(e.target.value)) })} />
            </Field>
          </div>
          <Switch label="เปิดระบบชวนเพื่อน" checked={f.enabled} disabled={!ready && !f.enabled}
            onChange={(enabled) => setF({ ...f, enabled })} />
          {!ready && <p className="text-sm text-stone-500">เลือกส่วนลดของเพื่อนใหม่และรางวัลของคนชวนก่อน จึงจะเปิดได้</p>}
          <ul className="list-disc space-y-1 pl-5 text-sm text-stone-600">
            <li>ใช้โค้ดของตัวเองไม่ได้ และสมาชิกหนึ่งคนถูกชวนได้ครั้งเดียว</li>
            <li>ใช้ได้เฉพาะบิลแรกของสมาชิกใหม่ ระบบตรวจอีกครั้งตอนรับเงิน</li>
            <li>เบอร์โทรซ้ำสมัครซ้ำไม่ได้อยู่แล้ว (หนึ่งเบอร์ต่อหนึ่งสมาชิก)</li>
          </ul>
          {error && <ErrorNotice message={error} />}
          <div className="flex justify-end"><Button type="submit" loading={busy}>บันทึก</Button></div>
        </form>
      </Panel>

      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-stone-900">โปรโมชันสำหรับชวนเพื่อน</h2>
          <div className="flex gap-2">
            <Button size="sm" variant="secondary" onClick={() => onCreate("referral_friend")}>+ ส่วนลดเพื่อนใหม่</Button>
            <Button size="sm" variant="secondary" onClick={() => onCreate("referral_reward")}>+ รางวัลคนชวน</Button>
          </div>
        </div>
        {promotions.length === 0 ? (
          <p className="rounded-xl border border-dashed border-stone-300 bg-white/60 p-5 text-sm text-stone-600">
            สร้างโปรโมชัน 2 อัน: ส่วนลดของเพื่อนใหม่ (เช่น ลด 50 บาทบิลแรก) และรางวัลของคนชวน (เช่น คูปองลด 10%) แล้วเลือกด้านบน
          </p>
        ) : (
          <ul className="space-y-3">
            {promotions.map((p) => <li key={p.id}><PromotionCard tiers={[]} promotion={p} branches={branches} onEdit={() => onEdit(p)} /></li>)}
          </ul>
        )}
      </div>
    </div>
  );
}
