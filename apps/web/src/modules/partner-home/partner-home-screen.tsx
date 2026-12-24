"use client";
import { useState } from "react";
import { byDue, partnerTotals } from "@rm/platform/partners";
import { Dialog, EmptyState, ErrorNotice, LinkButton, Panel, Stat, StatRow, useConfirm } from "@/components/ui";
import { date, num, thb } from "@/lib/format";
import { useSave } from "@/hooks/use-save";
import * as partnerApi from "./api-client";
import type { PartnerHome, PartnerShop } from "./schema";
import { BillingForm } from "./ui/billing-form";
import { receiptsHref } from "./receipts-href";
import { ShopRow } from "./ui/shop-row";

/** One partner: how many shops, what is due, and who needs a call. */
export function PartnerHomeScreen({ partner: p, today, titled }: { partner: PartnerHome["partners"][number]; today: string; titled: boolean }) {
  const confirm = useConfirm();
  const { save, busy, error, clear } = useSave();
  const [editing, setEditing] = useState<PartnerShop | null>(null);
  const t = partnerTotals(p.shops, today);
  const close = () => { if (!busy) { clear(); setEditing(null); } };

  async function received(s: PartnerShop) {
    const b = s.billing!;
    if (await confirm({ title: `รับ ${thb(b.fee)} จาก “${s.name}” แล้ว?`, description: `รอบที่ครบกำหนด ${date(b.dueOn)} จะปิด และเลื่อนไปรอบถัดไป ถ้าบันทึกผิดยกเลิกได้ในประวัติรับเงิน`, confirmLabel: "รับเงินแล้ว" })) {
      await save("บันทึกการรับเงินแล้ว", () => partnerApi.markReceived(s.id, { dueOn: b.dueOn, fee: b.fee }));
    }
  }

  return (
    <section className="space-y-6">
      {titled && <h2 className="text-lg font-semibold text-stone-900">{p.name}</h2>}
      <StatRow>
        <Stat label="ร้านที่ดูแล" value={num(t.running)} hint={`${num(t.branches)} สาขา`} />
        <Stat label="ครบกำหนดใน 30 วัน" value={thb(t.next30.amount)} hint={`${num(t.next30.shops)} ร้าน`} />
        <Stat label="เลยกำหนด" value={`${num(t.late.shops)} ร้าน`} tone={t.late.shops ? "warn" : "default"} hint={thb(t.late.amount)} />
        <Stat label="ค่าบริการต่อเดือน" value={thb(t.monthly)} hint={t.unset ? `ยังไม่ได้ตั้งรอบบิล ${num(t.unset)} ร้าน` : "รายปีคิดเฉลี่ยต่อเดือน"} />
        {p.commission.shops > 0 && <Stat label="ค่าคอมมิชชันเดือนนี้" value={thb(p.commission.month)} hint={`${num(p.commission.shops)} ร้านที่จ่ายตรงกับระบบ · รวม ${thb(p.commission.total)}`} />}
      </StatRow>
      {p.openRequests > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-l-2 border-amber-500 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          ร้านขอให้ติดต่อกลับ {num(p.openRequests)} คำขอ <LinkButton href="/requests" size="sm">ดูคำขอ</LinkButton>
        </div>
      )}
      <Panel title="ร้านและรอบบิล" description="เรียงจากรอบที่ใกล้ครบกำหนดที่สุด" action={<LinkButton href={receiptsHref({ partner: p.id })} size="sm">ประวัติรับเงิน</LinkButton>}>
        {error && !editing && <ErrorNotice message={error} />}
        {p.shops.length === 0 ? (
          <EmptyState icon="store" title="ยังไม่มีร้านที่ดูแล" action={<LinkButton href="/setup">เปิดร้านแรก</LinkButton>}>ร้านที่ทีมคุณเปิดจะขึ้นที่นี่ พร้อมรอบบิล</EmptyState>
        ) : (
          <ul className="divide-y divide-stone-100">
            {byDue(p.shops).map((s) => (
              <ShopRow key={s.id} shop={s} historyHref={receiptsHref({ partner: p.id, shop: s.id })} today={today} busy={busy} onBilling={() => { clear(); setEditing(s); }} onReceived={() => void received(s)} />
            ))}
          </ul>
        )}
      </Panel>
      <Dialog open={editing !== null} onClose={close} title={editing ? `รอบบิล: ${editing.name}` : ""}>
        {editing && (
          <BillingForm key={editing.id} initial={editing.billing} busy={busy} error={error} onCancel={close}
            onSubmit={(body) => void save("บันทึกรอบบิลแล้ว", () => partnerApi.setBilling(editing.id, body)).then((ok) => { if (ok) setEditing(null); })} />
        )}
      </Dialog>
    </section>
  );
}
