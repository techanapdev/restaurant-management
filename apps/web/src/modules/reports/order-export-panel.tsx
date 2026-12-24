"use client";
import { useState } from "react";
import { deliveryAppName, orderLineSheet, type DeliveryApp } from "@rm/restaurant";
import { Button, ErrorNotice, Field, Input, Panel, useToast } from "@/components/ui";
import { downloadCsv } from "@/lib/download-csv";
import { num } from "@/lib/format";
import { getAllOrderLines } from "./api-client";
import type { DaysQuery } from "./schema";

const MAX_DAYS = 31;

/** Every dish ordered over some days as one CSV file. */
export function OrderExportPanel({ branchId, branchCode, today, initial }: { branchId: string; branchCode: string; today: string; initial: DaysQuery }) {
  const [query, setQuery] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const toast = useToast();
  const days = (Date.parse(query.to) - Date.parse(query.from)) / 86_400_000 + 1;
  const ok = days >= 1 && days <= MAX_DAYS;

  async function save() {
    setBusy(true);
    setError(null);
    try {
      const rows = await getAllOrderLines(branchId, query);
      if (rows.length === 0) return toast.info("ช่วงนี้ไม่มีออร์เดอร์");
      downloadCsv(`orders-${branchCode}-${query.from}-${query.to}.csv`, orderLineSheet(rows, (k) => deliveryAppName(k as DeliveryApp)));
      toast.success("ดาวน์โหลดแล้ว", `${num(rows.length)} รายการ`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "ดาวน์โหลดไม่สำเร็จ");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel title="รายละเอียดออร์เดอร์ทั้งหมด" description="ไฟล์ CSV เปิดใน Excel ได้ หนึ่งแถวต่อหนึ่งรายการอาหาร มีเวลา โต๊ะ ตัวเลือก ราคา สถานะ เหตุผลที่ยกเลิก และพนักงานที่รับออร์เดอร์">
      <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); if (ok) void save(); }}>
        <Field label="ตั้งแต่"><Input type="date" max={today} value={query.from} onChange={(e) => setQuery({ ...query, from: e.target.value })} /></Field>
        <Field label="ถึง"><Input type="date" max={today} value={query.to} onChange={(e) => setQuery({ ...query, to: e.target.value })} /></Field>
        <Button type="submit" variant="secondary" className="h-11" loading={busy} disabled={!ok}>ดาวน์โหลด CSV</Button>
      </form>
      {!ok && <p className="mt-3 text-sm text-red-700">เลือกได้ครั้งละไม่เกิน {MAX_DAYS} วัน</p>}
      {error && <div className="mt-3"><ErrorNotice message={error} /></div>}
    </Panel>
  );
}
