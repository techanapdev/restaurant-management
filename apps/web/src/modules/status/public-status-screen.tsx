"use client";
import { ErrorNotice, Panel, Skeleton } from "@/components/ui";
import { useLiveQuery } from "@/hooks/use-live-query";
import { useOnline } from "@/hooks/use-online";
import { time } from "@/lib/format";
import { fetchStatus } from "./api-client";
import { PARTS } from "./constants";
import { CheckRow } from "./ui/check-row";
import { NoticeList } from "./ui/notice-list";

/** The public status page: every part checked now, and what the platform has announced. */
export function PublicStatusScreen() {
  const { data, error, reload } = useLiveQuery("system-status", fetchStatus, null, 30_000);
  const online = useOnline();
  if (!data) return error ? <ErrorNotice message={online ? error : "เครื่องนี้ไม่มีอินเทอร์เน็ต หรือระบบไม่ตอบสนอง"} onRetry={reload} /> : <Skeleton className="h-72" />;

  const open = (data.notices ?? []).filter((n) => !n.resolvedAt);
  const past = (data.notices ?? []).filter((n) => n.resolvedAt);
  const down = data.parts.filter((p) => !p.ok);
  const fine = online && down.length === 0 && open.length === 0;
  return (
    <div className="space-y-6">
      <div role="status">
        <p className={fine ? "text-2xl font-semibold text-brand-800" : "text-2xl font-semibold text-amber-900"}>
          {!online ? "ติดต่อระบบไม่ได้จากเครื่องนี้" : fine ? "ระบบใช้งานได้ปกติ" : down.length > 0 ? `มีปัญหา: ${down.map((p) => PARTS[p.key].label).join(", ")}` : open[0]!.title}
        </p>
        <p className="mt-1 text-sm text-stone-600">ตรวจล่าสุด {time(data.checkedAt)} น. ตรวจใหม่เองทุก 30 วินาที</p>
      </div>
      {open.length > 0 && <Panel title="ประกาศตอนนี้"><NoticeList notices={open} /></Panel>}
      <Panel title="แต่ละส่วนของระบบ">
        <ul className="divide-y divide-stone-200">
          {data.parts.map((p) => {
            const ok = p.key === "app" ? online : online ? p.ok : null;
            return <CheckRow key={p.key} label={PARTS[p.key].label} ok={ok} note={ok === false ? PARTS[p.key].down : undefined} />;
          })}
        </ul>
      </Panel>
      <Panel title="ย้อนหลัง 30 วัน">
        {data.notices === null ? <p className="text-sm text-stone-600">อ่านประกาศย้อนหลังไม่ได้ตอนนี้</p>
          : past.length === 0 ? <p className="text-sm text-stone-600">ไม่มีเหตุขัดข้องที่ประกาศไว้</p> : <NoticeList notices={past} />}
      </Panel>
    </div>
  );
}
