"use client";
import { useState } from "react";
import { CopyLink } from "@/components/copy-link";
import { Button, ErrorNotice, LinkButton, Skeleton, useConfirm } from "@/components/ui";
import { useLiveQuery } from "@/hooks/use-live-query";
import { useNow } from "@/hooks/use-now";
import { cn } from "@/lib/cn";
import { thb } from "@/lib/format";
import * as preorderApi from "./api-client";
import { clock, dayLabel, MODE_LABEL, type PreorderState } from "./constants";
import type { PreorderDetails } from "./schema";

/** What the customer reads first: where the order stands and what happens next. */
function headline(o: PreorderDetails): { title: string; text: string; tone: "wait" | "good" | "bad" } {
  const deliver = o.mode === "delivery";
  const says: Record<PreorderState, { title: string; text: string; tone: "wait" | "good" | "bad" }> = {
    waiting: { title: "รอร้านรับออร์เดอร์", text: "หน้านี้อัปเดตเอง เปิดค้างไว้หรือกลับมาดูทีหลังได้", tone: "wait" },
    accepted: { title: "ร้านรับออร์เดอร์แล้ว", text: "ร้านจะเริ่มทำเมื่อใกล้ถึงเวลา", tone: "good" },
    kitchen: { title: "กำลังทำอาหาร", text: deliver ? "ทำเสร็จแล้วร้านจะไปส่งตามเวลานัด" : "มารับได้ตามเวลานัด", tone: "good" },
    ready: { title: deliver ? "อาหารเสร็จแล้ว รอไปส่ง" : "อาหารพร้อมแล้ว มารับได้เลย", text: deliver ? "ร้านกำลังจะออกไปส่ง" : `แจ้งพนักงานว่าออร์เดอร์ #${o.code}`, tone: "good" },
    done: { title: "เรียบร้อยแล้ว", text: "ขอบคุณที่สั่งกับร้าน", tone: "good" },
    refused: { title: "ร้านไม่รับออร์เดอร์นี้", text: o.reason ?? "ติดต่อร้านได้ถ้าต้องการสอบถาม", tone: "bad" },
    cancelled: { title: "ยกเลิกแล้ว", text: "ร้านจะไม่ทำออร์เดอร์นี้", tone: "bad" },
    missed: { title: "ร้านไม่ได้ตอบรับทันเวลา", text: "ออร์เดอร์นี้ไม่ได้เข้าครัวและไม่มีค่าใช้จ่าย สั่งใหม่หรือโทรหาร้านได้", tone: "bad" },
  };
  return says[o.state];
}
const OVER: readonly PreorderState[] = ["done", "refused", "cancelled", "missed"];

/** The customer's link: progress, what was ordered, and a cancel button until the kitchen starts. */
export function PreorderStatusScreen({ token }: { token: string }) {
  const { data: o, error, reload, setData } = useLiveQuery(`preorder-status:${token}`, (signal) => preorderApi.fetchPreorder(token, signal), null, 15_000);
  const confirm = useConfirm();
  const now = useNow(60_000);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  async function cancel() {
    if (!(await confirm({ title: "ยกเลิกออร์เดอร์นี้?", description: "ร้านจะไม่ทำอาหารชุดนี้", confirmLabel: "ยกเลิกออร์เดอร์", tone: "danger" }))) return;
    setBusy(true);
    setFailure(null);
    try {
      setData(await preorderApi.cancelPreorder(token));
    } catch (err) {
      setFailure(err instanceof Error ? err.message : "ยกเลิกไม่สำเร็จ ลองอีกครั้ง");
      reload();
    } finally {
      setBusy(false);
    }
  }

  if (!o) {
    return (
      <main className="mx-auto max-w-md px-4 py-8">
        {error ? <ErrorNotice message={error} onRetry={reload} /> : <Skeleton className="h-80" />}
      </main>
    );
  }
  const says = headline(o);
  return (
    <main className="mx-auto max-w-md space-y-6 px-4 py-8">
      <header>
        <p className="text-sm text-stone-600">{o.shopName} · {o.branchName}</p>
        <div role="status">
          <h1 className={cn("mt-1 text-2xl font-semibold", says.tone === "bad" && "text-red-800", says.tone === "good" && "text-brand-800")}>{says.title}</h1>
          <p className="mt-1 text-stone-700">{says.text}</p>
        </div>
      </header>

      <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 border-y border-stone-200 py-4">
        <dt className="text-stone-600">เลขออร์เดอร์</dt><dd className="font-semibold tabular-nums">#{o.code}{o.queue && ` · คิว ${o.queue}`}</dd>
        <dt className="text-stone-600">{MODE_LABEL[o.mode]}</dt><dd className="font-semibold">{dayLabel(o.wantedAt, now)} {clock(o.wantedAt)} น.</dd>
        {o.name && <><dt className="text-stone-600">ชื่อ</dt><dd>{o.name}</dd></>}
        {o.address && <><dt className="text-stone-600">ส่งที่</dt><dd className="whitespace-pre-line">{o.address}</dd></>}
        {o.note && <><dt className="text-stone-600">หมายเหตุ</dt><dd>{o.note}</dd></>}
      </dl>

      <section>
        <ul className="space-y-2">
          {o.items.map((i) => (
            <li key={i.id} className="flex justify-between gap-3">
              <span>{i.qty} × {i.name}{i.note && <span className="block text-sm text-stone-600">{i.note}</span>}</span>
              <span className="tabular-nums">{thb(i.qty * i.unitPrice)}</span>
            </li>
          ))}
          {o.deliveryFee > 0 && <li className="flex justify-between gap-3"><span>ค่าส่ง</span><span className="tabular-nums">{thb(o.deliveryFee)}</span></li>}
        </ul>
        <p className="mt-3 flex justify-between border-t border-stone-200 pt-3 text-lg font-semibold"><span>รวม</span><span className="tabular-nums">{thb(o.total)}</span></p>
        {!OVER.includes(o.state) && <p className="mt-1 text-sm text-stone-600">รวมค่าบริการและ VAT ของร้านแล้ว {o.mode === "delivery" ? "ชำระกับร้านตอนรับของ" : "ชำระกับร้านตอนมารับ"}</p>}
      </section>

      {failure && <ErrorNotice message={failure} />}
      {error && <ErrorNotice message="อัปเดตสถานะไม่ได้ ข้อมูลด้านบนอาจไม่ล่าสุด" onRetry={reload} />}
      {OVER.includes(o.state)
        ? <LinkButton href={`/order/${o.branchId}`} variant="primary" className="w-full">สั่งใหม่</LinkButton>
        : (
          <div className="space-y-3">
            <div className="text-sm text-stone-600"><p className="mb-2">เก็บลิงก์นี้ไว้ดูสถานะ</p><CopyLink path={`/order/r/${token}`} /></div>
            {o.canCancel && <Button variant="secondary" className="w-full" loading={busy} onClick={() => void cancel()}>ยกเลิกออร์เดอร์</Button>}
          </div>
        )}
    </main>
  );
}
