import { aiChangeLines, aiChangeRooms, aiChangeTitle } from "@rm/restaurant";
import { Badge, Button, EmptyState, Icon } from "@/components/ui";
import { date, time } from "@/lib/format";
import type { AiChange } from "../schema";
import { RoomPreview } from "./room-preview";

type Step = "approve" | "reject" | "undo";
const STATUS = {
  proposed: ["รออนุมัติ", "warn"], applied: ["ใช้แล้ว", "success"], rejected: ["ไม่อนุมัติ", "neutral"], undone: ["ย้อนกลับแล้ว", "neutral"], expired: ["หมดอายุ", "neutral"],
} as const;

/** What AI apps asked to change and changed. Ones waiting for the owner come first, opened. */
export function ChangeList({ changes, busy, onDecide }: { changes: AiChange[]; busy: boolean; onDecide: (c: AiChange, step: Step) => void }) {
  if (changes.length === 0) return <EmptyState icon="undo" title="ยังไม่มีการแก้ไขผ่าน AI">เมื่อ AI ขอแก้ราคา เมนู หรือโปรโมชัน จะเห็นค่าก่อนและหลังที่นี่</EmptyState>;
  const waiting = changes.filter((c) => c.status === "proposed");
  return (
    <ul className="divide-y divide-stone-100">
      {[...waiting, ...changes.filter((c) => c.status !== "proposed")].map((c) => {
        const [label, tone] = STATUS[c.status];
        return (
          <li key={c.id}>
            <details className="group" open={c.status === "proposed"}>
              <summary className="flex min-h-11 cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-1 py-3 focus-visible:outline-2 focus-visible:outline-brand-600 [&::-webkit-details-marker]:hidden">
                <Icon name="chevron-right" className="shrink-0 text-stone-500 group-open:rotate-90" />
                <span className="min-w-0 flex-1 basis-48">
                  <span className="block break-words font-medium text-stone-900">{aiChangeTitle(c.kind, c.rows)}</span>
                  <span className="block text-sm text-stone-600">{c.app} · {date(c.createdAt)} {time(c.createdAt)}{c.status === "applied" && (c.byOwner ? " · เจ้าของอนุมัติ" : " · แก้จากแอป AI")}</span>
                </span>
                <Badge tone={tone}>{label}</Badge>
              </summary>
              <div className="space-y-4 pb-5 sm:pl-7">
                <Lines change={c} />
                {aiChangeRooms(c.rows).map((r) => <RoomPreview key={r.name} {...r} />)}
                {c.status === "proposed" && (
                  <div className="flex flex-wrap gap-3">
                    <Button disabled={busy} onClick={() => onDecide(c, "approve")}>อนุมัติและใช้ทันที</Button>
                    <Button variant="secondary" disabled={busy} onClick={() => onDecide(c, "reject")}>ไม่อนุมัติ</Button>
                  </div>
                )}
                {c.canUndo && <Button variant="secondary" disabled={busy} onClick={() => onDecide(c, "undo")}><Icon name="undo" size={16} /> ย้อนกลับ</Button>}
              </div>
            </details>
          </li>
        );
      })}
    </ul>
  );
}

function Lines({ change }: { change: AiChange }) {
  return (
    <ul className="max-h-96 max-w-3xl divide-y divide-stone-100 overflow-y-auto text-sm">
      {aiChangeLines(change.kind, change.rows).map((l, i) => (
        <li key={i} className="grid gap-x-4 gap-y-0.5 py-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <span className="min-w-0 break-words text-stone-900">{l.name}{l.label && <span className="text-stone-600"> · {l.label}</span>}</span>
          <span className="min-w-0 break-words tabular-nums text-stone-900">
            {l.before !== null && <><span className="sr-only">ก่อน </span><span className="text-stone-600">{l.before}</span><span aria-hidden className="px-2 text-stone-500">→</span><span className="sr-only">หลัง </span></>}
            <span className="font-medium">{l.after}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}
