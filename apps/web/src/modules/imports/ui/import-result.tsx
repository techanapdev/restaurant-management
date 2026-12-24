import type { ImportEntity } from "@rm/platform/imports";
import type { Counts, ShopImport } from "../schema";
import { ImportCounts } from "./import-counts";

/** What really went in: the database's own counts, plus rows the check had already left out. */
export function resultCounts({ entities, preview }: Pick<ShopImport, "entities" | "preview">): Counts {
  const out: Counts = {};
  for (const [e, s] of Object.entries(entities) as Array<[ImportEntity, ShopImport["entities"][ImportEntity]]>) {
    const rejected = preview?.counts[e]?.rejected ?? 0;
    if (s?.status !== "applied" || !s.result || (s.rows === 0 && rejected === 0)) continue;
    const r = s.result;
    out[e] = { created: r.created, updated: r.updated, unchanged: r.unchanged, keptEdits: r.kept_edits, rejected: Math.max(rejected, r.rejected) };
  }
  return out;
}

export function ImportResult(props: Pick<ShopImport, "entities" | "preview" | "membersApproved">) {
  const waiting = props.entities.members?.status === "staged" && props.entities.members.rows > 0 && !props.membersApproved;
  return (
    <div className="space-y-3">
      <ImportCounts counts={resultCounts(props)} after />
      {waiting && <p className="text-sm text-stone-700">ยังไม่ได้นำเข้าสมาชิก เพราะเจ้าของร้านไม่ได้อนุมัติส่วนนี้</p>}
    </div>
  );
}
