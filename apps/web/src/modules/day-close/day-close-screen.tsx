"use client";
/**
 * Daily close for one branch: open the cash drawer with a float, record
 * pay-ins / pay-outs, watch expected cash, count the drawer (by note or as a
 * total), close the day, and look back at past closes with their Z-reports.
 * Writes need dayclose.perform (the database checks); report.read can look.
 */
import { useState } from "react";
import { baht, cashDifference, expectedCash, newId, paperColumns } from "@rm/restaurant";
import { Badge, Button, ErrorNotice, Field, Panel, Stat, StatRow, Textarea, useConfirm, useToast } from "@/components/ui";
import { num, thb } from "@/lib/format";
import { printText } from "@/lib/print";
import { DayBillsPanel } from "@/modules/checkout/day-bills-panel";
import { OfflineReviewPanel } from "@/modules/offline-cash/review-panel";
import * as dayCloseApi from "./api-client";
import { useCashCount } from "./hooks/use-cash-count";
import { useDayClose } from "./hooks/use-day-close";
import { zReportText } from "./lib/z-report";
import type { DayClose, DayCloseStatus } from "./schema";
import { CashCount } from "./ui/cash-count";
import { CashDifference } from "./ui/cash-difference";
import { CloseDetailDialog } from "./ui/close-detail-dialog";
import { CloseHistory, DifferenceBadge } from "./ui/close-history";
import { DaySummary } from "./ui/day-summary";
import { DrawerPanel } from "./ui/drawer-panel";
import { MovementDialog } from "./ui/movement-dialog";

export function DayCloseScreen({ branchId, initial, bills }: {
  branchId: string;
  initial: { status: DayCloseStatus; history: DayClose[] };
  /** Today's bills, for users who may read them; `canVoid` may cancel one until the day is closed. */
  bills: { tenantId: string; canVoid: boolean } | null;
}) {
  const { status, history, error, busy, run, reload } = useDayClose(branchId, initial);
  const count = useCashCount();
  const [note, setNote] = useState("");
  const [movement, setMovement] = useState<{ kind: "pay_in" | "pay_out"; id: string } | null>(null);
  const [detailId, setDetailId] = useState<string | null>(null);
  const confirm = useConfirm();
  const toast = useToast();

  const { drawer, totals, canClose } = status;
  const expected = drawer
    ? expectedCash({
        openingFloat: baht(drawer.openingFloat), cashSales: baht(drawer.cashSales), cashRefunds: baht(drawer.cashRefunds),
        payIns: baht(drawer.payIns), payOuts: baht(drawer.payOuts),
      })
    : null;
  const difference = expected !== null && count.counted !== null ? cashDifference(count.counted, expected) : null;
  const detail = history.find((c) => c.id === detailId) ?? null;
  const lastClose = history.find((c) => c.businessDate === status.today) ?? null;
  const countBody = () => ({ counted: count.counted! / 100, denominations: count.denominations, note: note.trim() || null });

  async function closeDay() {
    const diffText = difference === null ? "" : difference === 0 ? "เงินตรง" : `${difference < 0 ? "ขาด" : "เกิน"} ${thb(Math.abs(difference) / 100)}`;
    const ok = await confirm({
      title: "ปิดรอบวันนี้?",
      description: `รับเงินรวม ${thb(totals.paymentsTotal)}${diffText ? ` · เงินสด${diffText}` : ""} ปิดแล้วแก้ไขไม่ได้`,
      confirmLabel: "ปิดรอบ",
    });
    if (!ok) return;
    const res = await run(() => dayCloseApi.closeDay(branchId, drawer ? countBody() : { counted: null, note: note.trim() || null }), "ปิดรอบแล้ว");
    if (res) {
      count.reset();
      setNote("");
      setDetailId(res.id);
    }
  }

  async function closeDrawerOnly() {
    const ok = await confirm({
      title: "ปิดลิ้นชัก (เปลี่ยนกะ)?",
      description: "ยอดนับนี้จะรวมในการปิดรอบวัน แล้วเปิดลิ้นชักใหม่สำหรับกะถัดไปได้",
      confirmLabel: "ปิดลิ้นชัก",
    });
    if (!ok) return;
    const res = await run(() => dayCloseApi.closeDrawer(branchId, countBody()), "ปิดลิ้นชักแล้ว");
    if (res) {
      count.reset();
      setNote("");
    }
  }

  async function print(c: DayClose) {
    const names = { shopName: status.shopName, branchName: status.branchName };
    if (status.printerWidth) {
      await run(() => dayCloseApi.printZReport(branchId, c.id, zReportText(c, names, paperColumns(status.printerWidth!))), "ส่งไปเครื่องพิมพ์แล้ว");
    } else {
      await printText(zReportText(c, names, paperColumns(80)), 80).catch(() => toast.error("พิมพ์ไม่สำเร็จ"));
    }
  }

  return (
    <div className="space-y-6">
      {error && <ErrorNotice message={error} onRetry={() => void reload()} />}

      <OfflineReviewPanel branchId={branchId} canResolve={canClose} onChanged={() => void reload()} />

      <div data-tour="dayclose-stats">
        <StatRow>
          <Stat label="รับเงินวันนี้" value={thb(totals.paymentsTotal)} hint={`${num(totals.billsCount)} บิลที่ชำระแล้ว`} />
          <Stat label="เงินสด" value={thb(totals.byMethod.cash ?? 0)} hint="ยืนยันแล้ววันนี้" />
          <Stat label="เงินสดที่ควรมีในลิ้นชัก" value={expected === null ? "-" : thb(expected / 100)}
            hint={drawer ? "อัปเดตเองเมื่อมีการขาย" : "ยังไม่ได้เปิดลิ้นชัก"} />
          <Stat label="ส่วนลด / ยกเลิก" value={thb(totals.discountsTotal + totals.voidsTotal)}
            hint={`ยกเลิก ${num(totals.voidsCount)} รายการ`} />
        </StatRow>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <div data-tour="dayclose-drawer">
          <DrawerPanel drawer={drawer} expected={expected === null ? null : expected / 100} canClose={canClose} busy={busy}
            onOpen={(f) => void run(() => dayCloseApi.openDrawer(branchId, f), "เปิดลิ้นชักแล้ว")}
            onMovement={(kind) => setMovement({ kind, id: newId() })} />
        </div>

        <div data-tour="dayclose-count">
          {status.todayClosed ? (
            <Panel title="ปิดรอบวันนี้แล้ว" action={lastClose && <DifferenceBadge value={lastClose.cashDifference} />}>
              {lastClose && <DaySummary t={lastClose} />}
              {lastClose && (
                <div className="mt-4 flex flex-wrap gap-2">
                  <Button variant="secondary" onClick={() => setDetailId(lastClose.id)}>ดูรายละเอียด</Button>
                  <Button variant="secondary" disabled={busy} onClick={() => void print(lastClose)}>พิมพ์ใบสรุป</Button>
                </div>
              )}
              {drawer && canClose && (
                <p className="mt-4 text-sm text-stone-500">ลิ้นชักที่เปิดอยู่จะรวมในการปิดรอบของวันถัดไป</p>
              )}
            </Panel>
          ) : (
            <Panel title="นับเงินและปิดรอบ"
              description={drawer ? "นับเงินในลิ้นชักแล้วเทียบกับยอดที่ควรมี" : "วันนี้ไม่ได้เปิดลิ้นชัก ปิดรอบได้โดยไม่ต้องนับเงิน"}
              action={status.unclaimedDrawers > 0 ? <Badge tone="info">ปิดลิ้นชักแล้ว {status.unclaimedDrawers} กะ</Badge> : undefined}>
              {!canClose ? (
                <p className="text-sm text-stone-500">ผู้จัดการสาขาเป็นคนนับเงินและปิดรอบ</p>
              ) : (
                <div className="space-y-4">
                  {drawer && expected !== null && (
                    <>
                      <CashCount state={count.state} onChange={count.setState} counted={count.counted} />
                      <CashDifference expected={expected} counted={count.counted} difference={difference} />
                    </>
                  )}
                  <Field label="หมายเหตุ" hint="เช่น เหตุผลที่เงินขาดหรือเกิน">
                    <Textarea rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
                  </Field>
                  <div className="flex flex-wrap justify-end gap-2" data-tour="dayclose-actions">
                    {drawer && (
                      <Button variant="secondary" disabled={busy || count.counted === null} onClick={() => void closeDrawerOnly()}>
                        ปิดลิ้นชัก (เปลี่ยนกะ)
                      </Button>
                    )}
                    <Button loading={busy} disabled={drawer !== null && count.counted === null} onClick={() => void closeDay()}>
                      ปิดรอบวัน
                    </Button>
                  </div>
                </div>
              )}
            </Panel>
          )}
        </div>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <Panel title="ยอดวันนี้ตามช่องทาง" description="นับเฉพาะการชำระที่ยืนยันแล้ว">
          <DaySummary t={totals} />
        </Panel>
        <div data-tour="dayclose-history">
          <Panel title="ปิดรอบที่ผ่านมา">
            <CloseHistory closes={history} onOpen={(c) => setDetailId(c.id)} />
          </Panel>
        </div>
      </div>

      {bills && (
        <DayBillsPanel tenantId={bills.tenantId} branchId={branchId} canVoid={bills.canVoid && !status.todayClosed} onVoided={() => void reload()} />
      )}

      <MovementDialog key={movement?.id ?? "none"} kind={movement?.kind ?? null} busy={busy} onClose={() => setMovement(null)}
        onSubmit={async (amount, reason) => {
          const m = movement!;
          const res = await run(() => dayCloseApi.recordMovement(branchId, { id: m.id, kind: m.kind, amount, reason }),
            m.kind === "pay_in" ? "บันทึกเงินเข้าแล้ว" : "บันทึกเงินออกแล้ว");
          if (res) setMovement(null);
        }} />
      <CloseDetailDialog close={detail} busy={busy} onPrint={(c) => void print(c)} onClose={() => setDetailId(null)} />
    </div>
  );
}
