"use client";
import { useState } from "react";
import { IMPORT_SOURCES, type ImportSource } from "@rm/platform/imports";
import { Button } from "@/components/ui";
import { SOURCE } from "./labels";

/** Say where the data comes from. */
export function StartForm({ busy, onStart }: { busy: boolean; onStart: (source: ImportSource) => void }) {
  const [source, setSource] = useState<ImportSource>("template-v1");
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); onStart(source); }}>
      <fieldset className="space-y-2">
        <legend className="mb-2 text-sm font-medium text-stone-700">ข้อมูลมาจากไหน</legend>
        {IMPORT_SOURCES.map((s) => (
          <label key={s} className="flex cursor-pointer items-start gap-3 rounded-lg border border-stone-200 p-3 has-checked:border-brand-700 has-checked:bg-brand-50">
            <input type="radio" name="source" value={s} checked={source === s} onChange={() => setSource(s)} className="mt-1 size-4 accent-brand-700" />
            <span>
              <span className="block font-medium text-stone-900">{SOURCE[s].label}</span>
              <span className="block text-sm text-stone-600">{SOURCE[s].description}</span>
            </span>
          </label>
        ))}
      </fieldset>
      <Button type="submit" loading={busy}>เริ่มนำเข้า</Button>
    </form>
  );
}
