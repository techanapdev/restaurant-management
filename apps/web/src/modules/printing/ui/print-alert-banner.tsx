import { useState } from "react";
import { groupPrintAlerts, slipName, waitedLabel, type PrintAlert } from "@rm/restaurant";
import { Button, Icon } from "@/components/ui";
import { cn } from "@/lib/cn";

/** Slips shown before "ดูทั้งหมด": the screen below is still needed to work. */
const SHOWN = 2;

/** Slips that did not print, with what to do about each. Reading aloud is the container's job. */
export function PrintAlertBanner({ items, bridgeOnline, now, busy, className, canMove, onReprint, onMove, onAcknowledge }: {
  items: PrintAlert[];
  bridgeOnline: boolean;
  now: number;
  busy: boolean;
  className?: string;
  canMove: (item: PrintAlert) => boolean;
  onReprint: (item: PrintAlert) => void;
  onMove: (item: PrintAlert) => void;
  onAcknowledge: (ids: string[]) => void;
}) {
  const [all, setAll] = useState(false);
  const { problems, moved } = groupPrintAlerts(items);
  const shown = all ? problems : problems.slice(0, SHOWN);

  return (
    <section aria-label="ใบที่พิมพ์ไม่ออก" className={cn("max-h-[45dvh] shrink-0 overflow-y-auto rounded-lg border text-sm", className,
      problems.length > 0 ? "border-red-200 bg-red-50 text-red-900" : "border-amber-200 bg-amber-50 text-amber-900")}>
      {problems.length > 0 && !bridgeOnline && (
        <p className="flex items-start gap-2 border-b border-red-200 px-3 py-2">
          <Icon name="wifi-off" className="mt-px" />
          <span>ตัวเชื่อมเครื่องพิมพ์ไม่ทำงาน ตรวจคอมพิวเตอร์ที่รันตัวเชื่อม ระหว่างนี้แจ้งรายการด้วยตัวเองแล้วกด “จัดการแล้ว”</span>
        </p>
      )}
      <ul className="divide-y divide-red-200">
        {shown.map((item) => (
          <li key={item.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2">
            <span className="flex min-w-0 flex-1 basis-60 items-start gap-2">
              <Icon name="printer" className="mt-px" />
              <span>
                <span className="font-semibold">{slipName(item.kind)}{item.where ? ` ${item.where}` : ""} พิมพ์ไม่ออก</span>
                <span className="block">
                  {item.printer}{item.movedTo ? ` และเครื่องสำรอง ${item.movedTo}` : ""} · ส่งมาแล้ว {waitedLabel(item.createdAt, now)}
                </span>
              </span>
            </span>
            <span className="flex flex-wrap gap-2">
              {/* With no bridge alive nothing can print, whichever printer is picked. */}
              {bridgeOnline && <Button size="sm" variant="secondary" disabled={busy} onClick={() => onReprint(item)}>พิมพ์ใหม่</Button>}
              {bridgeOnline && canMove(item) && (
                <Button size="sm" variant="secondary" disabled={busy} onClick={() => onMove(item)}>พิมพ์ที่เครื่องอื่น</Button>
              )}
              <Button size="sm" variant="secondary" disabled={busy} onClick={() => onAcknowledge([item.id])}>จัดการแล้ว</Button>
            </span>
          </li>
        ))}
      </ul>
      {problems.length > SHOWN && (
        <button type="button" aria-expanded={all} onClick={() => setAll(!all)}
          className="block min-h-11 w-full border-t border-red-200 px-3 text-left font-medium underline underline-offset-2">
          {all ? "ย่อรายการ" : `ดูทั้งหมด ${problems.length} ใบ`}
        </button>
      )}
      {moved.map((m, i) => (
        <div key={`${m.printer}|${m.movedTo}`} 
          className={cn("flex flex-wrap items-center gap-x-3 gap-y-2 border-amber-200 bg-amber-50 px-3 py-2 text-amber-900", (i > 0 || problems.length > 0) && "border-t")}>
          <span className="flex min-w-0 flex-1 basis-60 items-start gap-2">
            <Icon name="printer" className="mt-px" />
            <span>
              <span className="font-semibold">{m.printer} พิมพ์ไม่ออก ใช้เครื่องสำรอง {m.movedTo}</span>
              <span className="block">{m.places.slice(0, 4).join(", ")}{m.places.length > 4 ? ` และอีก ${m.places.length - 4}` : ""}</span>
            </span>
          </span>
          <Button size="sm" variant="secondary" disabled={busy} onClick={() => onAcknowledge(m.ids)}>จัดการแล้ว</Button>
        </div>
      ))}
    </section>
  );
}
