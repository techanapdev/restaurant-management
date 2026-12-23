"use client";
import { useEffect, useState } from "react";
import { EmptyState, ErrorNotice, Input, Panel, Skeleton, Stat } from "@/components/ui";
import { thb } from "@/lib/format";
import * as promoApi from "../api-client";
import { AUDIENCE_LABEL } from "../constants";
import type { PromotionReport } from "../schema";

const bkkDate = (d: Date) => new Date(d.getTime() + 7 * 3600_000).toISOString().slice(0, 10);

type Load = { kind: "loading" } | { kind: "failed"; message: string } | { kind: "ready"; data: PromotionReport };

/** Uses, discount given and sales per promotion, per branch, and referrals, for a date range. */
export function PromotionReportView({ tenantId }: { tenantId: string }) {
  const [range, setRange] = useState(() => {
    const today = new Date();
    return { from: bkkDate(new Date(today.getTime() - 29 * 86_400_000)), to: bkkDate(today) };
  });
  const [state, setState] = useState<Load>({ kind: "loading" });
  const [attempt, setAttempt] = useState(0);
  const valid = range.from <= range.to;

  useEffect(() => {
    if (!valid) return;
    const ctrl = new AbortController();
    promoApi.fetchReport(tenantId, range.from, range.to, ctrl.signal)
      .then((data) => setState({ kind: "ready", data }))
      .catch((err: unknown) => {
        if (!ctrl.signal.aborted) setState({ kind: "failed", message: err instanceof Error ? err.message : "โหลดรายงานไม่สำเร็จ" });
      });
    return () => ctrl.abort();
  }, [tenantId, range, valid, attempt]);

  const change = (k: "from" | "to") => (e: React.ChangeEvent<HTMLInputElement>) => {
    setState({ kind: "loading" });
    setRange((r) => ({ ...r, [k]: e.target.value }));
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end gap-3">
        <label className="text-sm text-stone-600">ตั้งแต่<Input type="date" value={range.from} max={range.to} onChange={change("from")} className="mt-1" /></label>
        <label className="text-sm text-stone-600">ถึง<Input type="date" value={range.to} min={range.from} onChange={change("to")} className="mt-1" /></label>
        {!valid && <p className="text-sm text-red-700">วันเริ่มต้องไม่หลังวันสิ้นสุด</p>}
      </div>

      {state.kind === "loading" && (
        <div className="space-y-4" aria-busy="true">
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-28" />)}</div>
          <Skeleton className="h-64" />
        </div>
      )}
      {state.kind === "failed" && (
        <ErrorNotice message={state.message} onRetry={() => { setState({ kind: "loading" }); setAttempt((n) => n + 1); }} />
      )}
      {state.kind === "ready" && <Report data={state.data} />}
    </div>
  );
}

function Report({ data }: { data: PromotionReport }) {
  const uses = data.promotions.reduce((s, p) => s + p.uses, 0);
  const discount = data.promotions.reduce((s, p) => s + p.discount, 0);
  const sales = data.promotions.reduce((s, p) => s + p.sales, 0);
  if (uses === 0 && data.referrals.total === 0) {
    return (
      <EmptyState title="ยังไม่มีการใช้โปรโมชันในช่วงนี้" icon="receipt">
        นับเฉพาะบิลที่จ่ายแล้ว ลองเลือกช่วงวันที่กว้างขึ้น
      </EmptyState>
    );
  }
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="บิลที่ใช้โปรโมชัน" value={uses.toLocaleString("th-TH")} />
        <Stat label="ส่วนลดที่ให้ไป" value={thb(discount)} />
        <Stat label="ยอดขายของบิลเหล่านั้น" value={thb(sales)} />
        <Stat label="เพื่อนที่ถูกชวน" value={data.referrals.total.toLocaleString("th-TH")}
          hint={`ได้รางวัล ${data.referrals.rewarded} · เกินเพดาน ${data.referrals.capped} · คนชวน ${data.referrals.referrers} คน`} />
      </div>

      <Panel title="แยกตามโปรโมชัน">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-stone-500">
              <tr className="border-b border-stone-100">
                <th className="px-5 py-2 font-medium">โปรโมชัน</th>
                <th className="px-3 py-2 text-right font-medium">ครั้ง</th>
                <th className="px-3 py-2 text-right font-medium">สมาชิก</th>
                <th className="px-3 py-2 text-right font-medium">ส่วนลด</th>
                <th className="px-5 py-2 text-right font-medium">ยอดขาย</th>
              </tr>
            </thead>
            <tbody>
              {data.promotions.map((p) => (
                <tr key={p.id} className="border-b border-stone-50 last:border-0">
                  <td className="px-5 py-3"><span className="font-medium text-stone-900">{p.name}</span>
                    <span className="block text-xs text-stone-500">{AUDIENCE_LABEL[p.audience]}</span></td>
                  <td className="px-3 py-3 text-right tabular-nums">{p.uses.toLocaleString("th-TH")}</td>
                  <td className="px-3 py-3 text-right tabular-nums">{p.members.toLocaleString("th-TH")}</td>
                  <td className="px-3 py-3 text-right tabular-nums">{thb(p.discount)}</td>
                  <td className="px-5 py-3 text-right tabular-nums">{thb(p.sales)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>

      {data.branches.length > 1 && (
        <Panel title="แยกตามสาขา">
          <ul className="divide-y divide-stone-100">
            {data.branches.map((b) => (
              <li key={b.branchId} className="flex justify-between px-5 py-3 text-sm">
                <span>{b.name}</span>
                <span className="tabular-nums text-stone-700">{b.uses} ครั้ง · {thb(b.discount)}</span>
              </li>
            ))}
          </ul>
        </Panel>
      )}
    </div>
  );
}
