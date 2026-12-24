"use client";
import { IMPORT_ENTITIES, type ImportEntity } from "@rm/platform/imports";
import { Stat, StatRow } from "@/components/ui";
import { num } from "@/lib/format";
import type { ShopImport } from "../schema";
import { ImportCounts } from "./import-counts";
import { ProblemList } from "./problem-list";
import { SampleRows } from "./sample-rows";

/** What the check found: totals, a few rows, and every problem. Nothing has been written yet. */
export function ImportPreviewView({ item, fileLabel }: { item: ShopImport; fileLabel: (name: string) => string }) {
  const p = item.preview!;
  const goingIn = (e: ImportEntity) => {
    const c = p.counts[e];
    return c ? c.created + c.updated + c.unchanged + c.keptEdits : 0;
  };
  const ready = IMPORT_ENTITIES.reduce((sum, e) => sum + goingIn(e), 0);
  return (
    <div className="space-y-6">
      <StatRow>
        <Stat label="แถวที่อ่านได้" value={num(p.rows)} />
        <Stat label="พร้อมนำเข้า" value={num(ready)} />
        <Stat label="ไม่นำเข้า" value={num(p.errors)} tone={p.errors > 0 ? "warn" : "default"} hint={p.errors > 0 ? "แก้ในไฟล์แล้วอัปโหลดใหม่ได้" : undefined} />
        <Stat label="ควรตรวจ" value={num(p.warnings)} />
      </StatRow>
      <section>
        <h3 className="mb-1 font-medium text-stone-900">จะเปลี่ยนอะไรในร้าน</h3>
        <ImportCounts counts={p.counts} />
        {goingIn("members") > 0 && (
          <p className="mt-2 text-sm text-stone-600">
            แต้มสมาชิกจะตั้งตามไฟล์นี้ ถ้าร้านเปิดขายและให้แต้มไปแล้ว อย่านำเข้าสมาชิกซ้ำ
            {p.membersWithoutConsent > 0 && ` สมาชิก ${num(p.membersWithoutConsent)} คนไม่มีวันที่ยินยอม จึงส่งข่าวสารให้ไม่ได้จนกว่าจะยินยอมเอง`}
          </p>
        )}
      </section>
      <section>
        <h3 className="mb-2 font-medium text-stone-900">ตัวอย่างข้อมูล</h3>
        <SampleRows key={item.checkedAt} importId={item.id} kinds={IMPORT_ENTITIES.filter((e) => goingIn(e) > 0)} />
      </section>
      {p.problems.length > 0 && (
        <section>
          <h3 className="mb-1 font-medium text-stone-900">ปัญหาที่พบ</h3>
          <ProblemList problems={p.problems} total={p.errors + p.warnings} fileLabel={fileLabel} />
        </section>
      )}
    </div>
  );
}
