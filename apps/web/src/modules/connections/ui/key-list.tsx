import { Badge, Button, EmptyState } from "@/components/ui";
import { date, time } from "@/lib/format";
import type { ApiKey } from "../schema";

export function KeyList({ keys, place, busy, onRevoke }: { keys: ApiKey[]; place: (branchId: string | null) => string; busy: boolean; onRevoke: (k: ApiKey) => void }) {
  if (keys.length === 0) return <EmptyState icon="settings" title="ยังไม่มีคีย์">สร้างคีย์เมื่อมีระบบอื่นต้องการดึงยอดขายของร้าน</EmptyState>;
  return (
    <ul className="divide-y divide-stone-100">
      {keys.map((k) => (
        <li key={k.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-3">
          <div className="min-w-0 flex-1 basis-56">
            <p className={k.revokedAt ? "font-medium text-stone-500" : "font-medium text-stone-900"}>{k.name} <span className="font-mono text-sm font-normal text-stone-500">…{k.tail}</span></p>
            <p className="text-sm text-stone-600">{place(k.branchId)} · สร้าง {date(k.createdAt)} · {k.lastUsedAt ? `ใช้ล่าสุด ${date(k.lastUsedAt)} ${time(k.lastUsedAt)}` : "ยังไม่เคยใช้"}</p>
          </div>
          {k.revokedAt ? <Badge tone="neutral">เพิกถอนแล้ว {date(k.revokedAt)}</Badge> : <Button variant="secondary" disabled={busy} onClick={() => onRevoke(k)}>เพิกถอน</Button>}
        </li>
      ))}
    </ul>
  );
}
