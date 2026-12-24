"use client";
import { Button } from "@/components/ui";
import { usePickupDisplay } from "./hooks/use-pickup-display";
import type { PickupDisplay } from "./schema";
import { DisplayBoard } from "./ui/display-board";

/** The screen customers watch at the counter. Opened by link, no sign-in. */
export function PickupDisplayScreen({ token, initial }: { token: string; initial: PickupDisplay }) {
  const { display, offline, canSound, fresh, start } = usePickupDisplay(token, initial);
  return (
    <div className="flex min-h-dvh flex-col bg-stone-900 text-white">
      <header className="flex flex-wrap items-center justify-between gap-3 px-6 py-4">
        <p className="text-xl font-semibold">{display.shop} <span className="font-normal text-stone-300">{display.branch}</span></p>
        {offline ? <p role="status" className="rounded-lg bg-amber-200 px-3 py-1.5 text-stone-900">ขาดการเชื่อมต่อ เลขอาจไม่ล่าสุด</p>
          : !canSound && display.enabled && <Button size="lg" onClick={start}>เปิดเสียงและแสดงเต็มจอ</Button>}
      </header>
      {display.enabled ? <DisplayBoard called={display.called} preparing={display.preparing} fresh={fresh} />
        : <p className="m-auto p-6 text-center text-3xl">ร้านปิดการเรียกคิวอยู่<br /><span className="text-xl text-stone-300">กรุณาสอบถามพนักงาน</span></p>}
    </div>
  );
}
