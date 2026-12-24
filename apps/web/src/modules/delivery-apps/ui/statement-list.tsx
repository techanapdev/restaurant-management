"use client";
import { useState } from "react";
import { deliveryAppName } from "@rm/restaurant";
import { Button, Input, Panel } from "@/components/ui";
import { date, num, thb } from "@/lib/format";
import type { Statement } from "../schema";

/** The report files behind the comparison, and whether the money of each arrived. */
export function StatementList({ statements, canEdit, busy, onReceived, onDelete }: {
  statements: readonly Statement[];
  canEdit: boolean;
  busy: boolean;
  onReceived: (statement: Statement, received: number | null) => void;
  onDelete: (statement: Statement) => void;
}) {
  return (
    <Panel title="ไฟล์ที่นำเข้า" description="ใส่ยอดที่เข้าบัญชีธนาคารจริง เพื่อดูว่าแอปโอนครบตามรายงานไหม">
      <ul className="divide-y divide-stone-100">
        {statements.map((s) => (
          <li key={s.id} className="grid gap-3 py-3 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center">
            <div className="min-w-0">
              <p className="font-medium text-stone-900">{deliveryAppName(s.app)} {s.from === s.to ? date(s.from) : `${date(s.from)} ถึง ${date(s.to)}`}</p>
              <p className="text-sm text-stone-600"><span className="break-all">{s.fileName}</span> · {num(s.orders)} ออร์เดอร์ · รายงานว่าโอน {thb(s.net)}</p>
              {s.received !== null && <Difference by={Math.round((s.received - s.net) * 100) / 100} />}
            </div>
            {canEdit ? (
              <div className="flex flex-wrap items-center gap-2">
                <Received key={s.received} statement={s} busy={busy} onSave={(v) => onReceived(s, v)} />
                <Button variant="ghost" className="h-11" disabled={busy} onClick={() => onDelete(s)}>ลบไฟล์</Button>
              </div>
            ) : s.received !== null && <p className="text-sm text-stone-600">เข้าบัญชี {thb(s.received)}</p>}
          </li>
        ))}
      </ul>
    </Panel>
  );
}

function Difference({ by }: { by: number }) {
  if (Math.abs(by) <= 1) return <p className="text-sm text-emerald-700">เงินเข้าครบ</p>;
  return <p className="text-sm font-medium text-amber-800">{by < 0 ? `เข้าขาด ${thb(-by)}` : `เข้าเกิน ${thb(by)}`}</p>;
}

function Received({ statement, busy, onSave }: { statement: Statement; busy: boolean; onSave: (received: number | null) => void }) {
  const saved = statement.received === null ? "" : String(statement.received);
  const [text, setText] = useState(saved);
  const value = text === "" ? null : Number(text);
  const ok = value === null || (Number.isFinite(value) && value <= 100_000_000);
  return (
    <form className="flex items-center gap-2" onSubmit={(e) => { e.preventDefault(); if (ok) onSave(value); }}>
      <Input inputMode="decimal" aria-label={`ยอดที่เข้าบัญชีของไฟล์ ${statement.fileName}`} placeholder="ยอดเข้าบัญชี" className="w-36 text-right tabular-nums"
        value={text} onChange={(e) => setText(e.target.value.replace(/[^\d.]/g, ""))} />
      <Button type="submit" variant="secondary" className="h-11" disabled={busy || !ok || text === saved}>บันทึก</Button>
    </form>
  );
}
