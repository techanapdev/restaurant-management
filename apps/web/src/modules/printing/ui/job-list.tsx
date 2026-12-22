import { Badge } from "@/components/ui";
import type { BranchPrinting } from "../schema";

type Job = BranchPrinting["jobs"][number];

const KIND: Record<Job["kind"], string> = { kitchen: "ใบครัว", receipt: "ใบเสร็จ", test: "ทดสอบ", z_report: "สรุปปิดรอบ" };
const STATUS: Record<Job["status"], { label: string; tone: "neutral" | "info" | "success" | "danger" }> = {
  queued: { label: "รอพิมพ์", tone: "neutral" },
  printing: { label: "กำลังพิมพ์", tone: "info" },
  done: { label: "พิมพ์แล้ว", tone: "success" },
  failed: { label: "พิมพ์ไม่ได้", tone: "danger" },
};

/** The latest print jobs, so staff can see a printer is out of paper or offline. */
export function JobList({ jobs }: { jobs: Job[] }) {
  if (jobs.length === 0) return <p className="text-sm text-stone-500">ยังไม่มีงานพิมพ์</p>;
  return (
    <ul className="divide-y divide-stone-100 text-sm">
      {jobs.map((j) => (
        <li key={j.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
          <span className="w-12 tabular-nums text-stone-500">
            {new Date(j.createdAt).toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit" })}
          </span>
          <span>{KIND[j.kind]} · {j.printer}</span>
          <Badge tone={STATUS[j.status].tone}>{STATUS[j.status].label}</Badge>
          {j.error && <span className="basis-full pl-15 text-xs text-red-700">{j.error} (ลอง {j.attempts} ครั้ง)</span>}
        </li>
      ))}
    </ul>
  );
}
