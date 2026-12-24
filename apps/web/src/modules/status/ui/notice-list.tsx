import { Badge } from "@/components/ui";
import { date, time } from "@/lib/format";
import { SEVERITY } from "../constants";
import type { SystemNotice } from "../schema";

const when = (iso: string) => `${date(iso)} ${time(iso)} น.`;

export function NoticeList({ notices, action }: { notices: SystemNotice[]; action?: (n: SystemNotice) => React.ReactNode }) {
  return (
    <ul className="divide-y divide-stone-200">
      {notices.map((n) => (
        <li key={n.id} className="flex flex-wrap items-start justify-between gap-3 py-4 first:pt-0 last:pb-0">
          <div className="min-w-0 flex-1 basis-64">
            <p className="flex flex-wrap items-center gap-2 font-medium">
              {n.title}
              {n.resolvedAt ? <Badge tone="success">แก้ไขแล้ว</Badge> : <Badge tone={SEVERITY[n.severity].tone}>{SEVERITY[n.severity].label}</Badge>}
            </p>
            {n.detail && <p className="mt-1 whitespace-pre-line text-sm text-stone-700">{n.detail}</p>}
            <p className="mt-1 text-sm text-stone-500">เริ่ม {when(n.startedAt)}{n.resolvedAt && ` · เสร็จ ${when(n.resolvedAt)}`}</p>
          </div>
          {action?.(n)}
        </li>
      ))}
    </ul>
  );
}
