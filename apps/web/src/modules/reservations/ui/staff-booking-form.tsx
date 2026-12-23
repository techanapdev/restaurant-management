"use client";
import { useEffect, useState } from "react";
import { Button, ErrorNotice, Field, Input, Skeleton, Stepper, Textarea } from "@/components/ui";
import { cn } from "@/lib/cn";
import * as resApi from "../api-client";
import { bkkInstant } from "../constants";
import type { FreeTable, StaffBookingBody } from "../schema";

/** Today: the next half hour from now; another day: 18:00. */
function firstTime(date: string) {
  const now = new Date(Date.now() + 7 * 3_600_000); // Bangkok wall clock, read as UTC
  if (date !== now.toISOString().slice(0, 10)) return "18:00";
  const mins = Math.min(23 * 60 + 30, Math.ceil((now.getUTCHours() * 60 + now.getUTCMinutes() + 1) / 30) * 30);
  return `${String(Math.floor(mins / 60)).padStart(2, "0")}:${String(mins % 60).padStart(2, "0")}`;
}

type Tables = { kind: "loading" } | { kind: "failed"; message: string } | { kind: "ready"; tables: FreeTable[] };

/**
 * Book for a caller: time, party, name and phone; tables are optional (empty = the system
 * picks the smallest free one that fits). Only tables free for the whole booking are shown.
 */
export function StaffBookingForm({ branchId, date, defaultMinutes, busy, error, onSubmit, onCancel }: {
  branchId: string;
  date: string;
  defaultMinutes: number;
  busy: boolean;
  error: string | null;
  onSubmit: (body: StaffBookingBody) => void;
  onCancel: () => void;
}) {
  const [f, setF] = useState(() => ({ date, time: firstTime(date), minutes: defaultMinutes, party: 2, name: "", phone: "", note: "" }));
  const [picked, setPicked] = useState<string[]>([]);
  const [tables, setTables] = useState<Tables>({ kind: "loading" });
  const [attempt, setAttempt] = useState(0);
  const startsAt = bkkInstant(f.date, f.time);

  useEffect(() => {
    const ctrl = new AbortController();
    resApi.fetchFreeTables(branchId, startsAt, f.minutes, ctrl.signal)
      .then((t) => setTables({ kind: "ready", tables: t.toSorted((a, b) => a.label.localeCompare(b.label, "th", { numeric: true })) }))
      .catch((err: unknown) => {
        if (!ctrl.signal.aborted) setTables({ kind: "failed", message: err instanceof Error ? err.message : "โหลดโต๊ะว่างไม่สำเร็จ" });
      });
    return () => ctrl.abort();
  }, [branchId, startsAt, f.minutes, attempt]);

  const change = (patch: Partial<typeof f>) => {
    setF((x) => ({ ...x, ...patch }));
    if ("date" in patch || "time" in patch || "minutes" in patch) { setPicked([]); setTables({ kind: "loading" }); }
  };
  const seats = tables.kind === "ready" ? tables.tables.filter((t) => picked.includes(t.id)).reduce((s, t) => s + t.seats, 0) : 0;

  return (
    <form className="space-y-4" onSubmit={(e) => {
      e.preventDefault();
      onSubmit({ startsAt, party: f.party, name: f.name, phone: f.phone, note: f.note || undefined, minutes: f.minutes, tableIds: picked });
    }}>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="วันที่"><Input type="date" value={f.date} onChange={(e) => change({ date: e.target.value })} required /></Field>
        <Field label="เวลา"><Input type="time" step={300} value={f.time} onChange={(e) => change({ time: e.target.value })} required /></Field>
        <Field label="นั่งนาน (นาที)">
          <Input type="number" inputMode="numeric" min={15} max={720} step={15} value={f.minutes}
            onChange={(e) => change({ minutes: Math.trunc(Number(e.target.value)) || defaultMinutes })} />
        </Field>
      </div>
      <div className="flex items-center justify-between gap-3">
        <span className="text-sm font-medium text-stone-700">จำนวนคน</span>
        <Stepper label="จำนวนคน" value={f.party} min={1} max={100} onChange={(party) => change({ party })} />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="ชื่อผู้จอง"><Input value={f.name} onChange={(e) => change({ name: e.target.value })} maxLength={100} required /></Field>
        <Field label="เบอร์โทร (ไม่บังคับ)"><Input type="tel" inputMode="tel" value={f.phone} onChange={(e) => change({ phone: e.target.value })} maxLength={15} /></Field>
      </div>
      <Field label="หมายเหตุ (ไม่บังคับ)"><Textarea rows={2} value={f.note} onChange={(e) => change({ note: e.target.value })} maxLength={300} /></Field>

      <fieldset className="space-y-2">
        <legend className="text-sm font-medium text-stone-700">
          โต๊ะ <span className="font-normal text-stone-500">· ไม่เลือก = ระบบเลือกโต๊ะเล็กสุดที่นั่งพอให้{picked.length > 0 && ` · เลือกแล้ว ${seats} ที่นั่ง`}</span>
        </legend>
        {tables.kind === "loading" && <Skeleton className="h-12" />}
        {tables.kind === "failed" && <ErrorNotice message={tables.message} onRetry={() => { setTables({ kind: "loading" }); setAttempt((n) => n + 1); }} />}
        {tables.kind === "ready" && (tables.tables.length === 0 ? (
          <p className="text-sm text-amber-800">ไม่มีโต๊ะว่างตลอดช่วงเวลานี้</p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {tables.tables.map((t) => {
              const on = picked.includes(t.id);
              return (
                <button key={t.id} type="button" aria-pressed={on}
                  onClick={() => setPicked((p) => (on ? p.filter((x) => x !== t.id) : [...p, t.id]))}
                  className={cn("rounded-lg px-3 py-2 text-sm ring-1", on ? "bg-stone-900 text-white ring-stone-900" : "bg-white ring-stone-200 hover:bg-stone-50")}>
                  {t.label} <span className={on ? "text-stone-300" : "text-stone-500"}>{t.seats} ที่</span>
                </button>
              );
            })}
          </div>
        ))}
        {picked.length > 0 && seats < f.party && <p className="text-sm text-amber-800">ที่นั่งที่เลือก ({seats}) น้อยกว่าจำนวนคน</p>}
      </fieldset>

      {error && <ErrorNotice message={error} />}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" onClick={onCancel}>ยกเลิก</Button>
        <Button type="submit" loading={busy}>บันทึกการจอง</Button>
      </div>
    </form>
  );
}
