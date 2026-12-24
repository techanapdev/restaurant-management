"use client";
import { useEffect, useState } from "react";
import { ENTITY_LABEL, type ImportEntity } from "@rm/platform/imports";
import { Skeleton } from "@/components/ui";
import { date, num, thb, time } from "@/lib/format";
import { fetchImportSamples } from "../api-client";
import type { ImportSamples } from "../schema";

type Cell = string | number | null;
const satang = (v: Cell) => thb(Number(v) / 100);
const HEAD: Record<ImportEntity, ReadonlyArray<[title: string, show?: (v: Cell) => string]>> = {
  categories: [["ชื่อหมวด"]],
  modifiers: [["กลุ่ม"], ["ตัวเลือก"]],
  items: [["เมนู"], ["หมวด"], ["ราคา", satang]],
  tables: [["โต๊ะ"], ["สาขา"], ["โซน"], ["ที่นั่ง"]],
  members: [["ชื่อ"], ["เบอร์"], ["แต้ม", (v) => num(Number(v))]],
  sales: [["เลขที่บิล"], ["เวลา", (v) => `${date(String(v))} ${time(String(v))}`], ["ยอด", satang]],
};

/** The first rows of each kind that has something to bring in, as they will look in the shop. */
export function SampleRows({ importId, kinds }: { importId: string; kinds: ImportEntity[] }) {
  const [samples, setSamples] = useState<ImportSamples | "failed" | null>(null);
  useEffect(() => {
    let gone = false;
    fetchImportSamples(importId).then((s) => { if (!gone) setSamples(s); }, () => { if (!gone) setSamples("failed"); });
    return () => { gone = true; };
  }, [importId]);
  if (samples === null) return <Skeleton className="h-32" />;
  if (samples === "failed") return <p className="text-sm text-stone-600">โหลดตัวอย่างไม่ได้ ลองโหลดหน้าใหม่</p>;
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      {kinds.filter((e) => samples[e].length > 0).map((e) => (
        <div key={e} className="min-w-0">
          <h4 className="mb-1 text-sm font-medium text-stone-900">{ENTITY_LABEL[e]}</h4>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead><tr className="border-b border-stone-200 text-stone-600">{HEAD[e].map(([h]) => <th key={h} className="py-1.5 pr-3 font-medium">{h}</th>)}</tr></thead>
              <tbody className="divide-y divide-stone-100">
                {samples[e].map((r, i) => (
                  <tr key={i}>{HEAD[e].map(([h, show], c) => <td key={h} className="max-w-64 truncate py-1.5 pr-3">{r[c] === null || r[c] === undefined ? "–" : show ? show(r[c]) : r[c]}</td>)}</tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ))}
    </div>
  );
}
