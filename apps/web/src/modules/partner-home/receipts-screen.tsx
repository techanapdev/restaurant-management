"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { ColumnChart } from "@/components/charts";
import { Badge, Button, Dialog, EmptyState, ErrorNotice, Field, LinkButton, Panel, Select, Stat, StatRow } from "@/components/ui";
import { cn } from "@/lib/cn";
import { date, num, thb, time } from "@/lib/format";
import { useSave } from "@/hooks/use-save";
import * as partnerApi from "./api-client";
import { downloadReceipts } from "./lib/download-receipts";
import type { PartnerIncome, Receipt, ReceiptPage } from "./schema";
import { CancelForm } from "./ui/cancel-form";
import { receiptsHref } from "./receipts-href";

const monthName = (m: string, month: "short" | "long") =>
  new Intl.DateTimeFormat("th-TH", { month, year: month === "short" ? "2-digit" : "numeric", timeZone: "UTC" }).format(new Date(`${m}-01T00:00:00Z`));

/** What a partner has received: per month, and every receipt; all shops or one. */
export function ReceiptsScreen({ partnerId, shop, page, pageSize, income, receipts }: {
  partnerId: string;
  shop?: string;
  page: number;
  pageSize: number;
  income: PartnerIncome;
  receipts: ReceiptPage;
}) {
  const router = useRouter();
  const { save, busy, error, clear } = useSave();
  const [cancelling, setCancelling] = useState<Receipt | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const pages = Math.max(1, Math.ceil(receipts.total / pageSize));
  const now = income.months.at(-1)!;
  const last = income.months.at(-2)!;
  const year = income.months.reduce((n, m) => n + Number(m.amount), 0);
  const close = () => { if (!busy) { clear(); setCancelling(null); } };

  async function download() {
    setDownloading(true);
    setProblem(null);
    try {
      await downloadReceipts(partnerId, shop);
    } catch (err) {
      setProblem(err instanceof Error ? err.message : "ดาวน์โหลดไม่สำเร็จ");
    } finally {
      setDownloading(false);
    }
  }

  return (
    <div className="space-y-6">
      {income.shops.length > 0 && (
        <div className="flex flex-wrap items-end justify-between gap-3">
          <Field label="ร้าน" className="w-full sm:w-72">
            <Select value={shop ?? ""} onChange={(e) => router.push(receiptsHref({ partner: partnerId, shop: e.target.value || undefined }))}
              options={[{ value: "", label: "ทุกร้าน" }, ...income.shops.map((s) => ({ value: s.id, label: s.name })),
                ...(shop && !income.shops.some((s) => s.id === shop) ? [{ value: shop, label: "ร้านที่เลือก" }] : [])]} />
          </Field>
          <Button variant="secondary" loading={downloading} disabled={receipts.total === 0} onClick={() => void download()}>ดาวน์โหลด CSV</Button>
        </div>
      )}
      {problem && <ErrorNotice message={problem} />}
      <StatRow className="max-lg:[&>:last-child]:col-span-2">
        <Stat label="รับแล้วเดือนนี้" value={thb(now.amount)} hint={`${num(now.receipts)} รายการ`} />
        <Stat label="เดือนก่อน" value={thb(last.amount)} hint={`${num(last.receipts)} รายการ`} />
        <Stat label="รวม 12 เดือน" value={thb(year)} hint="ไม่นับรายการที่ยกเลิก" />
      </StatRow>
      {receipts.total === 0 ? (
        <EmptyState icon="receipt" title="ยังไม่มีประวัติรับเงิน" action={<LinkButton href="/partner">ไปที่รอบบิล</LinkButton>}>
          เมื่อกด “รับเงินแล้ว” ที่ร้านไหน รายการจะขึ้นที่นี่ รอบที่รับก่อนเปิดใช้ประวัติไม่มีข้อมูลย้อนหลัง
        </EmptyState>
      ) : (
        <>
          <Panel title="รับแล้วต่อเดือน" description="นับตามวันที่กดรับเงิน 12 เดือนล่าสุด">
            <ColumnChart label="เงินที่รับแล้วต่อเดือน" valueLabel="รับแล้ว" highlight={income.months.length - 1}
              data={income.months.map((m) => ({ label: monthName(m.month, "short"), title: monthName(m.month, "long"), value: Number(m.amount) }))} />
          </Panel>
          <Panel title="รายการรับเงิน" description="ยกเลิกได้เฉพาะรายการล่าสุดของแต่ละร้าน">
            <ul className="divide-y divide-stone-100">
              {receipts.rows.map((r) => (
                <li key={r.id} className="grid gap-x-6 gap-y-2 py-4 sm:grid-cols-[minmax(0,1fr)_9rem_6rem] sm:items-center">
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-2 font-medium text-stone-900">{r.shopName}{r.cancelledAt && <Badge tone="danger">ยกเลิกแล้ว</Badge>}</p>
                    <p className="text-sm text-stone-600">
                      รอบ {date(r.dueOn)} ({r.cycle === "yearly" ? "รายปี" : "รายเดือน"}) · รับ {date(r.receivedAt)} {time(r.receivedAt)}{r.recordedBy && ` โดย ${r.recordedBy}`}
                    </p>
                    {r.cancelledAt && <p className="break-words text-sm text-stone-600">ยกเลิก {date(r.cancelledAt)}{r.cancelledBy && ` โดย ${r.cancelledBy}`}: {r.cancelReason}</p>}
                  </div>
                  <p className={cn("tabular-nums sm:text-right", r.cancelledAt ? "text-stone-500 line-through" : "font-medium text-stone-900")}>{thb(r.amount)}</p>
                  <div className="sm:text-right">{r.canCancel && <Button size="sm" variant="ghost" disabled={busy} aria-label={`ยกเลิกรายการของ ${r.shopName}`} onClick={() => { clear(); setCancelling(r); }}>ยกเลิก</Button>}</div>
                </li>
              ))}
            </ul>
            {receipts.rows.length === 0 && <p className="text-sm text-stone-500">ไม่มีรายการในหน้านี้</p>}
            {pages > 1 && (
              <nav aria-label="หน้า" className="flex items-center justify-between gap-3 border-t border-stone-100 pt-4 text-sm text-stone-600">
                {page > 1 ? <LinkButton href={receiptsHref({ partner: partnerId, shop, page: Math.min(page - 1, pages) })} size="sm">ก่อนหน้า</LinkButton> : <span />}
                <span className="tabular-nums">หน้า {num(page)} จาก {num(pages)} · {num(receipts.total)} รายการ</span>
                {page < pages ? <LinkButton href={receiptsHref({ partner: partnerId, shop, page: page + 1 })} size="sm">ถัดไป</LinkButton> : <span />}
              </nav>
            )}
          </Panel>
        </>
      )}
      <Dialog open={cancelling !== null} onClose={close} title="ยกเลิกรายการรับเงิน">
        {cancelling && (
          <CancelForm key={cancelling.id} receipt={cancelling} busy={busy} error={error} onClose={close}
            onSubmit={(reason) => void save("ยกเลิกรายการแล้ว", () => partnerApi.cancelReceipt(cancelling.id, reason)).then((ok) => { if (ok) setCancelling(null); })} />
        )}
      </Dialog>
    </div>
  );
}
