"use client";
import { useState } from "react";
import { SHEET_FIELDS, SHEET_KIND_LABEL, sheetsProblem, type SheetChoice, type SheetKind } from "@rm/platform/imports";
import { Button, Field, Select } from "@/components/ui";
import type { Branch, FoundSheet, ImportMapping } from "../schema";
import { Disclosure } from "./disclosure";

const KINDS = [{ value: "", label: "ไม่นำเข้าตารางนี้" }, ...(Object.keys(SHEET_KIND_LABEL) as SheetKind[]).map((k) => ({ value: k, label: SHEET_KIND_LABEL[k] }))];

/** Say what each table holds and which column is which, starting from our guess. */
export function MatchForm({ sheets, saved, branches, fileLabel, busy, onSave }: {
  sheets: FoundSheet[];
  saved: ImportMapping["sheets"];
  branches: Branch[];
  fileLabel: (name: string) => string;
  busy: boolean;
  onSave: (sheets: SheetChoice[]) => void;
}) {
  const [choices, setChoices] = useState<SheetChoice[]>(() => sheets.map((s) =>
    saved?.find((c) => c.file === s.file && (c.sheet ?? "") === (s.sheet ?? "")) ?? {
      file: s.file, sheet: s.sheet, kind: s.kind, headerRow: s.headerRow, columns: s.columns,
      branch: s.kind === "tables" && s.columns.branch === undefined && branches.length === 1 ? branches[0]!.code : undefined,
    }));
  const change = (i: number, next: Partial<SheetChoice>) => setChoices((all) => all.map((c, at) => (at === i ? { ...c, ...next } : c)));
  const problem = sheetsProblem(choices);

  return (
    <form className="space-y-6" onSubmit={(e) => { e.preventDefault(); if (!problem) onSave(choices); }}>
      {sheets.map((s, i) => {
        const c = choices[i]!;
        const name = fileLabel(s.file) + (s.sheet ? ` › ${s.sheet}` : "");
        const columns = s.headers.map((h, col) => ({ value: String(col), label: h || `คอลัมน์ที่ ${col + 1}` }));
        return (
          <section key={`${s.file}#${s.sheet ?? ""}`} aria-label={name} className="space-y-3 border-t border-stone-200 pt-5 first:border-0 first:pt-0">
            <Field label={<span className="break-all">{name}</span>} className="max-w-sm">
              <Select options={KINDS} value={c.kind} disabled={busy} onChange={(e) => {
                const kind = e.target.value as SheetKind | "";
                change(i, { kind, columns: kind === s.kind ? s.columns : {}, branch: kind === "tables" && branches.length === 1 ? branches[0]!.code : undefined });
              }} />
            </Field>
            {c.kind && (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {SHEET_FIELDS[c.kind].map((f) => {
                  const col = c.columns[f.key];
                  const example = col === undefined ? "" : s.samples.map((r) => r[col]).filter(Boolean).slice(0, 2).join(", ");
                  return (
                    <Field key={f.key} label={f.required ? `${f.label} (จำเป็น)` : f.label} hint={example ? `เช่น ${example}` : undefined}>
                      <Select options={[{ value: "", label: f.required ? "เลือกคอลัมน์" : "ไม่มีในไฟล์" }, ...columns]} value={col === undefined ? "" : String(col)} disabled={busy}
                        onChange={(e) => {
                          const next = { ...c.columns };
                          if (e.target.value === "") delete next[f.key];
                          else next[f.key] = Number(e.target.value);
                          change(i, { columns: next });
                        }} />
                    </Field>
                  );
                })}
                {c.kind === "tables" && c.columns.branch === undefined && (
                  <Field label="โต๊ะทั้งหมดอยู่ที่สาขา (จำเป็น)">
                    <Select options={[{ value: "", label: "เลือกสาขา" }, ...branches.map((b) => ({ value: b.code, label: b.name }))]}
                      value={c.branch ?? ""} disabled={busy} onChange={(e) => change(i, { branch: e.target.value || undefined })} />
                  </Field>
                )}
              </div>
            )}
            {s.samples.length > 0 && (
              <Disclosure className="text-sm text-stone-700" summary={`ดูแถวแรก ๆ ในไฟล์ (หัวตารางอยู่แถว ${s.headerRow})`}>
                <div className="overflow-x-auto rounded-lg border border-stone-200">
                  <table className="w-full text-left">
                    <thead className="bg-stone-50 text-stone-600"><tr>{columns.map((h) => <th key={h.value} className="whitespace-nowrap px-3 py-2 font-medium">{h.label}</th>)}</tr></thead>
                    <tbody className="divide-y divide-stone-100">
                      {s.samples.map((r, at) => <tr key={at}>{r.map((v, col) => <td key={col} className="whitespace-nowrap px-3 py-2">{v}</td>)}</tr>)}
                    </tbody>
                  </table>
                </div>
              </Disclosure>
            )}
          </section>
        );
      })}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" loading={busy} disabled={!!problem}>ตรวจข้อมูล</Button>
        {problem && <p className="text-sm text-stone-600">{problem}</p>}
      </div>
    </form>
  );
}
