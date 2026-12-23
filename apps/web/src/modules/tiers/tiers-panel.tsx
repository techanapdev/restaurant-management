"use client";
import { useState } from "react";
import { Button, Dialog, EmptyState, ErrorNotice, useConfirm } from "@/components/ui";
import { num, thb } from "@/lib/format";
import { useSave } from "@/hooks/use-save";
import * as tiersApi from "./api-client";
import type { Tier, TiersPage } from "./schema";
import { LineMenus } from "./ui/line-menus";
import { TierForm } from "./ui/tier-form";

type Coupon = { id: string; name: string; offer: string };

/** Brand: the levels members climb by what they pay in a year, what each gives, and its menu in LINE. */
export function TiersPanel({ tenantId, data, coupons, onNewCoupon }: { tenantId: string; data: TiersPage; coupons: readonly Coupon[]; onNewCoupon: () => void }) {
  const confirm = useConfirm();
  const { save, busy, error, clear } = useSave();
  const [editing, setEditing] = useState<Tier | "new" | null>(null);
  const open = (e: Tier | "new") => { clear(); setEditing(e); };
  const close = () => { if (!busy) { clear(); setEditing(null); } };
  const { tiers } = data;

  async function remove(t: Tier) {
    if (await confirm({ title: `ลบระดับ “${t.name}”?`, description: "สมาชิกในระดับนี้จะไปอยู่ระดับที่ต่ำกว่าทันที", confirmLabel: "ลบระดับ", tone: "danger" })) {
      await save("ลบระดับแล้ว", () => tiersApi.deleteTier(t.id));
    }
  }

  return (
    <div className="space-y-8">
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-stone-600">คิดจากยอดที่จ่ายใน 12 เดือนล่าสุด ปรับเองทุกครั้งที่ปิดหรือยกเลิกบิล</p>
          {tiers.length > 0 && <Button disabled={tiers.length >= 10} onClick={() => open("new")}>เพิ่มระดับ</Button>}
        </div>
        {error && editing === null && <ErrorNotice message={error} />}
        {tiers.length === 0 ? (
          <EmptyState title="ยังไม่มีระดับสมาชิก" icon="users" action={<Button onClick={() => open("new")}>เพิ่มระดับแรก</Button>}>
            ตั้งชื่อ ยอดที่ต้องถึง และสิทธิ์ของแต่ละระดับ เช่น แต้มคูณ 2 หรือคูปองวันเกิด
          </EmptyState>
        ) : (
          <ul className="divide-y divide-stone-100 rounded-xl border border-stone-200 bg-white px-5">
            {tiers.map((t) => (
              <li key={t.id} className="flex flex-wrap items-center gap-3 py-4">
                <div className="min-w-0 flex-1 basis-52">
                  <p className="font-medium text-stone-900">{t.name}</p>
                  <p className="text-sm text-stone-500">
                    {[t.minSpend > 0 ? `ยอดครบ ${thb(t.minSpend)}` : "สมาชิกทุกคนเริ่มที่นี่", t.multiplier > 1 && `แต้มคูณ ${num(t.multiplier)}`,
                      t.birthdayPromotionId && `คูปองวันเกิด ${coupons.find((c) => c.id === t.birthdayPromotionId)?.name ?? ""}`].filter(Boolean).join(" · ")}
                  </p>
                  {t.perks && <p className="whitespace-pre-line text-sm text-stone-500">{t.perks}</p>}
                </div>
                <div className="flex gap-2">
                  <Button size="sm" variant="secondary" onClick={() => open(t)}>แก้ไข</Button>
                  <Button size="sm" variant="ghost" disabled={busy} onClick={() => void remove(t)}>ลบ</Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
      <LineMenus tenantId={tenantId} data={data} />
      <Dialog open={editing !== null} onClose={close} title={editing === "new" ? "เพิ่มระดับ" : "แก้ไขระดับ"}>
        {editing && (
          <TierForm key={editing === "new" ? "new" : editing.id} initial={editing === "new" ? undefined : editing} first={tiers.length === 0}
            coupons={coupons} busy={busy} error={error} onCancel={close} onNewCoupon={() => { setEditing(null); onNewCoupon(); }}
            onSubmit={(body) => void save("บันทึกระดับแล้ว", () =>
              editing === "new" ? tiersApi.createTier(tenantId, body) : tiersApi.updateTier(editing.id, body)).then((ok) => { if (ok) setEditing(null); })} />
        )}
      </Dialog>
    </div>
  );
}
