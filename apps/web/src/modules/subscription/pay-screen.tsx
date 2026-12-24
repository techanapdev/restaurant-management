"use client";
import { useState } from "react";
import { Badge, Button, ErrorNotice, Icon, LinkButton, Panel, Skeleton } from "@/components/ui";
import { cn } from "@/lib/cn";
import { thb } from "@/lib/format";
import { cycleOf, VAT_INCLUDED } from "@/modules/plans/format";
import * as subscriptionApi from "./api-client";
import { usePayment } from "./hooks/use-payment";
import { tokenizeCard, type CardInput } from "./lib/omise-js";
import { REFUND_POLICY } from "./lib/refund-policy";
import type { SubscriptionPayment } from "./schema";
import { CardForm } from "./ui/card-form";

/** Pay a month or a year of a plan, or follow a payment the bank sent the owner back from. */
export function PayScreen({ tenantId, plan, publicKey, paymentId }: {
  tenantId: string;
  plan: { key: string; name: string; amount: number; cycle: "monthly" | "yearly"; unit: { price: number; branches: number } | null };
  publicKey: string;
  paymentId: string | null;
}) {
  const [method, setMethod] = useState<"promptpay" | "card">("promptpay");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const current = usePayment(paymentId);
  const { per } = cycleOf(plan.cycle);
  const chosen = { planKey: plan.key, cycle: plan.cycle, amount: plan.amount };
  const back = `/t/${tenantId}/plan`;

  async function start(make: () => Promise<SubscriptionPayment>) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const p = await make();
      if (p.status === "failed") setError(p.message);
      else if (p.status === "pending" && p.authorizeUrl) {
        window.location.assign(p.authorizeUrl); // the bank's confirmation page, then back here
        return;
      } else current.follow(p);
    } catch (err) {
      setError(err instanceof Error ? err.message : "ชำระไม่สำเร็จ ลองใหม่อีกครั้ง");
    }
    setBusy(false);
  }
  const payCard = (card: CardInput, autoRenew: boolean) =>
    start(async () => subscriptionApi.pay(tenantId, { method: "card", ...chosen, token: await tokenizeCard(publicKey, card), autoRenew }));

  if (current.payment?.status === "successful") {
    return (
      <Panel title="ชำระเรียบร้อย">
        <div className="space-y-4">
          <p className="flex items-center gap-2 text-stone-700"><Icon name="check-circle" className="text-emerald-600" />ร้านใช้งานได้ต่ออีก 1 {per}</p>
          <LinkButton href={back} variant="primary">กลับหน้าแพ็กเกจ</LinkButton>
        </div>
      </Panel>
    );
  }

  return (
    <div className="mx-auto max-w-lg space-y-6">
      <Panel title={`แพ็กเกจ ${plan.name}`} action={<Badge tone="warn">โหมดทดสอบ</Badge>} description={`1 ${per} เริ่มนับเมื่อครบช่วงทดลองหรือรอบที่จ่ายไว้`}>
        <p className="text-3xl font-semibold tabular-nums">{thb(plan.amount)} <span className="text-base font-normal text-stone-600">{VAT_INCLUDED}</span></p>
        {plan.unit && (
          <p className="mt-1 text-sm text-stone-600">
            {thb(plan.unit.price)} × {plan.unit.branches} สาขา{plan.cycle === "monthly" ? " สาขาที่เปิดเพิ่มคิดในรอบถัดไป" : " เปิดสาขาเพิ่มระหว่างปี ติดต่อทีมงาน"}
          </p>
        )}
      </Panel>

      {current.waiting ? (
        <Panel title={current.payment?.qrUrl ? "สแกนจ่ายด้วยแอปธนาคาร" : "กำลังตรวจการชำระ"}>
          <div className="space-y-4 text-center">
            {current.payment?.qrUrl ? (
              // eslint-disable-next-line @next/next/no-img-element -- one-time QR from Omise
              <img src={current.payment.qrUrl} alt={`QR PromptPay ${thb(plan.amount)}`} className="mx-auto w-64 max-w-full rounded-lg bg-white" />
            ) : <Skeleton className="mx-auto h-24" />}
            <p role="status" className="text-sm text-stone-600">หน้านี้เปลี่ยนเองเมื่อได้รับเงิน</p>
            {current.error && <ErrorNotice message={current.error} onRetry={current.retry} />}
            <Button variant="ghost" onClick={current.reset}>เลือกวิธีอื่น</Button>
          </div>
        </Panel>
      ) : (
        <Panel title="วิธีชำระ">
          <div className="space-y-5">
            <div className="grid grid-cols-2 gap-2" role="group" aria-label="วิธีชำระ">
              {([["promptpay", "PromptPay"], ["card", "บัตรเครดิต/เดบิต"]] as const).map(([value, label]) => (
                <button key={value} type="button" aria-pressed={method === value} disabled={busy} onClick={() => { setMethod(value); setError(null); }}
                  className={cn("h-12 rounded-lg border px-2 text-sm font-medium", method === value ? "border-stone-900 bg-stone-900 text-white" : "border-stone-300 bg-white text-stone-700")}>{label}</button>
              ))}
            </div>
            {(error ?? current.payment?.message) && <ErrorNotice message={(error ?? current.payment?.message)!} />}
            {method === "promptpay" ? (
              <>
                <p className="text-sm text-stone-600">จ่ายทีละ{per} ระบบไม่ตัดเงินอัตโนมัติ</p>
                <Button size="lg" className="w-full" loading={busy}
                  onClick={() => void start(() => subscriptionApi.pay(tenantId, { method: "promptpay", ...chosen }))}>สร้าง QR {thb(plan.amount)}</Button>
              </>
            ) : <CardForm per={per} amountLabel={thb(plan.amount)} busy={busy} onPay={(c, r) => void payCard(c, r)} />}
            <section aria-labelledby="refund" className="rounded-lg bg-stone-50 p-4 text-sm text-stone-700">
              <h3 id="refund" className="font-medium text-stone-900">การยกเลิกและคืนเงิน</h3>
              <ul className="mt-1.5 list-disc space-y-1 pl-5">{REFUND_POLICY.map((l) => <li key={l}>{l}</li>)}</ul>
              <a href="/refund-policy" target="_blank" rel="noopener" className="mt-2 inline-block py-1 font-medium underline underline-offset-2">อ่านนโยบายฉบับเต็ม</a>
            </section>
          </div>
        </Panel>
      )}
      <div className="text-center"><LinkButton href={back} variant="ghost">กลับหน้าแพ็กเกจ</LinkButton></div>
    </div>
  );
}
