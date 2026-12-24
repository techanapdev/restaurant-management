"use client";
import { useState } from "react";
import { ENTITY_LABEL, problemsCsv, readableKey, type ImportEntity, type ImportProblem } from "@rm/platform/imports";
import { Badge, Button } from "@/components/ui";
import { num } from "@/lib/format";

const PAGE = 50;

/** Every problem by row, worst first, and the same list as a file to fix the source by. */
export function ProblemList({ problems, total, fileLabel }: { problems: ImportProblem[]; total: number; fileLabel: (name: string) => string }) {
  const [shown, setShown] = useState(PAGE);
  const sorted = [...problems.filter((p) => p.level === "error"), ...problems.filter((p) => p.level !== "error")];

  function download() {
    const url = URL.createObjectURL(new Blob([problemsCsv(sorted, fileLabel)], { type: "text/csv;charset=utf-8" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: "import-problems.csv" });
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }

  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-stone-600">{total > problems.length ? `แสดง ${num(problems.length)} จาก ${num(total)} เรื่อง` : `${num(total)} เรื่อง`}</p>
        <Button size="sm" variant="secondary" onClick={download}>ดาวน์โหลดเป็น CSV</Button>
      </div>
      <ul className="divide-y divide-stone-100 border-y border-stone-100">
        {sorted.slice(0, shown).map((p, i) => (
          <li key={i} className="flex items-start gap-3 py-2.5 text-sm">
            <Badge tone={p.level === "error" ? "danger" : "warn"} className="mt-0.5 shrink-0">{p.level === "error" ? "ไม่นำเข้า" : "ควรตรวจ"}</Badge>
            <span className="min-w-0 break-words">
              <span className="text-stone-900">{p.reason}</span>
              <span className="block text-stone-600">
                {[ENTITY_LABEL[p.entity as ImportEntity] ?? p.entity, p.file && fileLabel(p.file), p.row && `แถว ${num(p.row)}`, p.key && readableKey(p.key)].filter(Boolean).join(" · ")}
              </span>
            </span>
          </li>
        ))}
      </ul>
      {sorted.length > shown && <Button size="sm" variant="ghost" className="mt-2" onClick={() => setShown((n) => n + PAGE)}>ดูเพิ่ม</Button>}
    </div>
  );
}
