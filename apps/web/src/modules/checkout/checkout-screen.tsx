"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { DashboardLink } from "@/components/dashboard-link";
import { Button, EmptyState, ErrorNotice, Icon, LinkButton, LiveBadge, Skeleton, useToast } from "@/components/ui";
import { PageTour } from "@/components/tour/page-tour";
import { useIdempotencyKey } from "@/hooks/use-idempotency-key";
import { thb } from "@/lib/format";
import * as checkoutApi from "./api-client";
import { useCheckout } from "./hooks/use-checkout";
import { useLineSelection } from "./hooks/use-line-selection";
import { placeLabel, printReceipt, printTaxInvoice } from "./lib/receipt";
import { LeftoverStrip } from "./ui/leftover-strip";
import { BillCard } from "./ui/bill-card";
import { BillDiscounts } from "./ui/bill-discounts";
import { FeedbackQrDialog } from "@/modules/feedback/feedback-qr-dialog";
import { PrintAlerts } from "@/modules/printing/print-alerts";
import { lookupMember } from "@/modules/members/api-client";
import { DiscountDialog } from "./ui/discount-dialog";
import { PaymentPanel } from "./ui/payment-panel";
import { ScanDialog } from "./ui/scan-dialog";
import { SplitDialog } from "./ui/split-dialog";
import { VoidBillDialog } from "./ui/void-bill-dialog";
import { TaxInvoiceDialog } from "./ui/tax-invoice-dialog";
import { OfflineCashStatus } from "@/modules/offline-cash/offline-cash-status";
import { useWaitingOrders, WaitingOrdersNotice } from "@/modules/table-qr/waiting-orders";
import type { Bill, PaymentMethod, TaxInvoiceBody } from "./schema";

type DialogState = { kind: "split" | "discount" | "taxInvoice" | "void" | "scan" | "feedback"; billId: string } | null;

/** Container for checking out a party: bills, splitting, discounts and payment. */
export function CheckoutScreen({ tenantId, branchId, sessionId, autoBill = false, canVoid = false, seesDashboard }: {
  tenantId: string;
  branchId: string;
  sessionId: string;
  /** Bill everything as soon as the party loads (counter "send and pay"). */
  autoBill?: boolean;
  /** May cancel a paid bill (hides the button only; the database decides). */
  canVoid?: boolean;
  /** May open the branch dashboard (report.read); others get no link to it. */
  seesDashboard: boolean;
}) {
  const { checkout, error, live, busy, run, reload, dismissError } = useCheckout(sessionId, branchId);
  const selection = useLineSelection();
  const payKey = useIdempotencyKey();
  const toast = useToast();
  const waitingOrders = useWaitingOrders(branchId, reload);
  const [activeBillId, setActiveBillId] = useState<string | null>(null);
  const [dialog, setDialog] = useState<DialogState>(null);
  // Cash change is only known here; kept per bill for the receipt.
  const [changeByBill, setChangeByBill] = useState<Record<string, number>>({});
  const floorHref = `/t/${tenantId}/b/${branchId}/floor`;
  const autoBilled = useRef(false);

  const needsBill = !!checkout && checkout.session.status !== "closed" && checkout.bills.length === 0 && checkout.unbilledCount > 0;
  useEffect(() => {
    if (!autoBill || !needsBill || autoBilled.current) return;
    autoBilled.current = true;
    void run(() => checkoutApi.prepareBill(sessionId));
  }, [autoBill, needsBill, run, sessionId]);

  if (!checkout) {
    return error ? <div className="m-6"><ErrorNotice message={error} onRetry={reload} /></div> : <Skeleton className="m-6 h-[70vh]" />;
  }

  const { session, bills } = checkout;
  const vatMode = checkout.branch.billing.vatMode ?? "inclusive";
  const openBills = bills.filter((b) => b.status === "open");
  const active = openBills.find((b) => b.id === activeBillId) ?? openBills[0];
  const titleOf = (id: string) => (bills.length > 1 ? `บิล ${bills.findIndex((b) => b.id === id) + 1}/${bills.length}` : "บิล");
  const dialogBill = dialog ? bills.find((b) => b.id === dialog.billId) : undefined;
  const closed = session.status === "closed";

  const prepare = () => void run(() => checkoutApi.prepareBill(sessionId));

  async function pay(billId: string, p: { method: PaymentMethod | "other"; amount: number; reference: string | null; received: boolean; change: number }) {
    // Same bill, method and amount → same id: a retry after a timeout can't charge twice.
    const id = payKey.keyFor(`${billId}|${p.method}|${p.amount}`);
    const result = await run(() => checkoutApi.recordPayment(billId, { id, method: p.method, amount: p.amount, reference: p.reference, received: p.received }));
    if (!result) return; // error is shown; the id is kept for a retry
    payKey.settle();
    if (p.method === "cash") setChangeByBill((m) => ({ ...m, [billId]: (m[billId] ?? 0) + p.change }));
    if (result.status === "pending") toast.info("บันทึกแล้ว", "รอยืนยันว่าได้รับเงิน");
    else toast.success(result.billStatus === "paid" ? "ชำระครบแล้ว" : "รับชำระแล้ว");
  }

  /** A member's QR: they go on the bill, with the coupon they chose. Failures are shown in the dialog. */
  async function scan(billId: string, code: string) {
    const r = await checkoutApi.scanMember(billId, code);
    setDialog(null);
    reload();
    const who = r.member ?? "สมาชิก";
    if (r.problem) toast.error("ใช้คูปองไม่ได้", `${r.problem} (เลือก ${who} ในบิลแล้ว)`);
    else if (r.promotion) toast.success(`ใช้ ${r.promotion} แล้ว`, `${who} · ลด ${thb(r.amount)}`);
    else toast.success(`เลือก ${who} แล้ว`);
  }

  /** Issue the tax invoice (or fetch the issued one, for a reprint) and print it. */
  async function taxInvoice(bill: Bill, buyer?: TaxInvoiceBody) {
    const invoice = await run(() =>
      buyer ? checkoutApi.issueTaxInvoice(bill.id, buyer) : checkoutApi.fetchTaxInvoice(bill.id),
    );
    if (invoice && checkout) print(printTaxInvoice(checkout, invoice, bill));
  }

  /** Report where a document went (the bridge queue can refuse, e.g. no printer set). */
  function print(job: Promise<"bridge" | "device">) {
    job.then((where) => where === "bridge" && toast.success("ส่งไปเครื่องพิมพ์ใบเสร็จแล้ว"))
      .catch((err: unknown) => toast.error("พิมพ์ไม่สำเร็จ", err instanceof Error ? err.message : undefined));
  }

  return (
    <div className="grid min-h-dvh lg:h-dvh lg:grid-cols-[1fr_420px]">
      <section className="flex min-h-0 flex-col gap-4 overflow-hidden p-4">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            {seesDashboard && <DashboardLink tenantId={tenantId} branchId={branchId} />}
            <LinkButton href={floorHref} size="sm"><Icon name="chevron-left" size={16} />ผังโต๊ะ</LinkButton>
            <h1 className="text-lg font-semibold">เช็กบิล · {placeLabel(session)}</h1>
          </div>
          <div className="flex items-center gap-3">
            <LiveBadge state={live} />
            <OfflineCashStatus sessionId={sessionId} />
            <PageTour screen="checkout" />
            {session.status === "billing" && (
              <Button size="sm" variant="ghost" disabled={busy} onClick={() => void run(() => checkoutApi.reopenSession(sessionId))}>
                กลับไปสั่งเพิ่ม
              </Button>
            )}
          </div>
        </header>
        <PrintAlerts branchId={branchId} />
        <WaitingOrdersNotice waiting={waitingOrders} />

        {error && <ErrorNotice message={error} onRetry={dismissError} />}

        {!closed && checkout.offlineCash && (
          <div role="alert" className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            <p className="font-medium">รับเงินสดออฟไลน์ไว้แล้ว {thb(checkout.offlineCash.amount)} อย่าเก็บเงินซ้ำ</p>
            <p>รอผู้จัดการตรวจที่หน้าปิดรอบรายวัน</p>
          </div>
        )}

        {closed && bills.length === 0 && (
          <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-stone-100 p-4 text-stone-800">
            <span className="font-medium">บิลของ {placeLabel(session)} ถูกยกเลิกและคืนเงินแล้ว</span>
            <Link href={floorHref} className="font-medium underline">กลับผังโต๊ะ</Link>
          </div>
        )}

        {closed && bills.length > 0 && (
          <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-emerald-50 p-4 text-emerald-900">
            <span className="font-medium">ชำระครบแล้ว · {placeLabel(session)} ปิดเรียบร้อย</span>
            <Link href={floorHref} className="font-medium underline">กลับผังโต๊ะ</Link>
          </div>
        )}

        {!closed && checkout.unbilledCount > 0 && (
          bills.length === 0 ? (
            <EmptyState icon="receipt" title="ยังไม่ได้ออกบิล"
              action={<Button size="lg" loading={busy} onClick={prepare} data-tour="checkout-issue"><Icon name="receipt" size={18} />ออกบิล</Button>}>
              มี {checkout.unbilledCount} รายการรอออกบิล ตรวจรายการและส่วนลดได้หลังออกบิล
            </EmptyState>
          ) : (
            <div className="flex flex-wrap items-center gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
              <Icon name="info" className="text-amber-600" />
              <span className="flex-1">มี {checkout.unbilledCount} รายการใหม่ที่ยังไม่อยู่ในบิล</span>
              <Button size="sm" variant="secondary" disabled={busy} onClick={prepare} data-tour="checkout-issue">เพิ่มเข้าบิล</Button>
            </div>
          )
        )}

        {!closed && checkout.leftover && (
          <LeftoverStrip key={checkout.leftover.grams} feePer100g={checkout.leftover.feePer100g} grams={checkout.leftover.grams}
            disabled={busy} onSave={(grams) => void run(() => checkoutApi.setLeftover(sessionId, grams))} />
        )}

        {selection.billId && (
          <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-amber-100 p-3 text-amber-900">
            <span>เลือกรายการที่จะแยกไปบิลใหม่ ({selection.picked.size})</span>
            <span className="flex gap-2">
              <Button size="sm" variant="secondary" onClick={selection.cancel}>ยกเลิก</Button>
              <Button size="sm" disabled={busy || selection.picked.size === 0} onClick={() => {
                const billId = selection.billId!;
                const lines = [...selection.picked].map(([lineId, qty]) => ({ lineId, qty }));
                selection.cancel();
                void run(() => checkoutApi.moveLines(billId, lines)).then((r) => r && setActiveBillId(r.id));
              }}>แยกเป็นบิลใหม่</Button>
            </span>
          </div>
        )}

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto pb-4">
          {!closed && bills.length === 0 && !checkout.unbilledCount && <EmptyState title="ยังไม่มีรายการให้เช็กบิล" />}
          <div className="grid gap-4 xl:grid-cols-2">
            {bills.map((bill) => (
              <BillCard
                key={bill.id}
                bill={bill}
                title={titleOf(bill.id)}
                vatMode={vatMode}
                active={bill.id === active?.id}
                picking={selection.billId === bill.id ? selection.picked : null}
                busy={busy}
                canMerge={openBills.length > 1 && bill.id !== openBills[0]?.id}
                onPick={(line, qty) => selection.set(line.id, qty)}
                onSelect={() => setActiveBillId(bill.id)}
                onSplit={() => setDialog({ kind: "split", billId: bill.id })}
                onStartMove={() => selection.start(bill.id)}
                onMerge={() => void run(() => checkoutApi.mergeBills(openBills[0]!.id, bill.id))}
                onDiscount={() => setDialog({ kind: "discount", billId: bill.id })}
                taxInvoices={checkout.taxInvoices || checkout.taxInfoIncomplete || bill.taxInvoice !== null}
                onPrint={() => print(printReceipt(checkout, bill, changeByBill[bill.id]))}
                onTaxInvoice={() => {
                  if (bill.taxInvoice) void taxInvoice(bill);
                  else if (checkout.taxInfoIncomplete) toast.error("ร้านยังกรอกข้อมูลภาษีไม่ครบ", "ให้เจ้าของร้านกรอกที่เมนู ร้านและทีม > ข้อมูลภาษี");
                  else setDialog({ kind: "taxInvoice", billId: bill.id });
                }}
                onFeedback={checkout.asksFeedback ? () => setDialog({ kind: "feedback", billId: bill.id }) : undefined}
                onVoid={canVoid ? () => setDialog({ kind: "void", billId: bill.id }) : undefined}
              />
            ))}
          </div>
        </div>
      </section>

      <aside data-tour="checkout-pay" className="border-t border-stone-200 bg-white p-4 lg:border-l lg:border-t-0 lg:overflow-y-auto">
        {active && (
          <div className="mb-4">
            <BillDiscounts key={active.id} bill={active} presets={checkout.presets} loyalty={checkout.loyalty}
              shopName={checkout.shopName} busy={busy}
              onPreset={(presetId) => void run(() => checkoutApi.applyPreset(active.id, presetId))}
              onFindMember={(phone, signUp) => lookupMember(checkout.tenantId, signUp
                ? { phone, name: signUp.name, privacyNoticeVersion: signUp.noticeVersion, marketingConsent: signUp.marketing }
                : { phone })}
              onMember={(customerId) => void run(() => checkoutApi.setBillMember(active.id, customerId))}
              onRedeem={(points) => void run(() => checkoutApi.redeemPoints(active.id, points))}
              referrals={checkout.referrals} customerCode={checkout.customerCode}
              onApplyCode={async (code) => (await run(() => checkoutApi.applyPromoCode(active.id, code))) !== undefined}
              onRemovePromo={() => void run(() => checkoutApi.removePromo(active.id))}
              onScan={checkout.memberQr ? () => setDialog({ kind: "scan", billId: active.id }) : undefined} />
          </div>
        )}
        {active ? (
          <PaymentPanel
            key={active.id}
            bill={active}
            title={titleOf(active.id)}
            promptPayId={checkout.branch.promptPayId}
            methods={checkout.paymentMethods}
            deliveryApp={checkout.deliveryApp}
            busy={busy}
            onPay={(p) => void pay(active.id, p)}
            onConfirm={(payment, accept) => void run(() => checkoutApi.confirmPayment(payment.id, accept))}
          />
        ) : (
          <div className="grid h-full place-items-center text-center">
            <div className="flex flex-col items-center">
              <p className="text-sm font-medium text-stone-600">{closed ? "ไม่มียอดค้างชำระ" : "ยังไม่มีบิลให้ชำระ"}</p>
              {!closed && <p className="text-sm text-stone-600">ออกบิลก่อน แล้วรับชำระที่นี่</p>}
            </div>
          </div>
        )}
      </aside>

      {dialog?.kind === "split" && dialogBill && (
        <SplitDialog total={dialogBill.total} busy={busy} onClose={() => setDialog(null)}
          onSplit={(parts) => { setDialog(null); void run(() => checkoutApi.splitEvenly(dialogBill.id, parts)); }} />
      )}
      {dialog?.kind === "discount" && dialogBill && (
        <DiscountDialog subtotal={dialogBill.subtotal} current={{ amount: dialogBill.discount, reason: dialogBill.discountReason }}
          busy={busy} onClose={() => setDialog(null)}
          onSave={(body) => { setDialog(null); void run(() => checkoutApi.setDiscount(dialogBill.id, body)); }} />
      )}
      {dialog?.kind === "scan" && dialogBill && (
        <ScanDialog onClose={() => setDialog(null)} onScan={(code) => scan(dialogBill.id, code)} />
      )}
      {dialog?.kind === "feedback" && dialogBill && <FeedbackQrDialog billId={dialogBill.id} onClose={() => setDialog(null)} />}
      {dialog?.kind === "void" && dialogBill && (
        <VoidBillDialog total={dialogBill.total} busy={busy}
          cashOnly={dialogBill.payments.every((p) => p.method === "cash" || p.status !== "confirmed")}
          onClose={() => setDialog(null)}
          onVoid={(body) => {
            setDialog(null);
            void run(() => checkoutApi.voidBill(dialogBill.id, body)).then((r) => r && toast.success("ยกเลิกบิลแล้ว", `คืนเงินลูกค้า ${thb(dialogBill.total)}`));
          }} />
      )}
      {dialog?.kind === "taxInvoice" && dialogBill && (
        <TaxInvoiceDialog busy={busy} onClose={() => setDialog(null)}
          onIssue={(buyer) => { setDialog(null); void taxInvoice(dialogBill, buyer); }} />
      )}
    </div>
  );
}
