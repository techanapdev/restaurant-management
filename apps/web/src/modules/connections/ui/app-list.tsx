import { Button, EmptyState } from "@/components/ui";
import { date, time } from "@/lib/format";
import { WRITE_SCOPES } from "../constants";
import type { AiApp } from "../schema";

/** AI apps the owner let in by signing in. */
export function AppList({ apps, place, busy, onDisconnect }: { apps: AiApp[]; place: (branchId: string | null) => string; busy: boolean; onDisconnect: (a: AiApp) => void }) {
  if (apps.length === 0) return <EmptyState icon="settings" title="ยังไม่ได้เชื่อมแอป AI">เพิ่มที่อยู่ด้านล่างในแอป AI ที่ใช้อยู่ แล้วเข้าสู่ระบบเพื่ออนุญาต</EmptyState>;
  return (
    <ul className="divide-y divide-stone-100">
      {apps.map((a) => (
        <li key={a.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-3">
          <div className="min-w-0 flex-1 basis-56">
            <p className="font-medium text-stone-900">{a.name} <span className="text-sm font-normal text-stone-500">{new URL(a.clientId).hostname}</span></p>
            <p className="text-sm text-stone-600">{["อ่าน", ...WRITE_SCOPES.filter((w) => a.scopes.includes(w.scope)).map((w) => w.short)].join(" + ")} · {place(a.branchId)} · เชื่อม {date(a.createdAt)} · {a.lastUsedAt ? `ใช้ล่าสุด ${date(a.lastUsedAt)} ${time(a.lastUsedAt)}` : "ยังไม่เคยใช้"}</p>
          </div>
          <Button variant="secondary" disabled={busy} onClick={() => onDisconnect(a)}>ยกเลิกการเชื่อม</Button>
        </li>
      ))}
    </ul>
  );
}
