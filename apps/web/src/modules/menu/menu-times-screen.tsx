"use client";
import { useState } from "react";
import { onSaleAt, saleTimeText } from "@rm/restaurant";
import { Badge, Button, EmptyState, ErrorNotice, Icon, Panel, useConfirm } from "@/components/ui";
import { useNow } from "@/hooks/use-now";
import { useSave } from "@/hooks/use-save";
import * as menuApi from "./api-client";
import type { MenuEditorData, MenuTime } from "./schema";
import { MenuTimeDialog } from "./ui/menu-time-dialog";

/** Parts of the menu sold only at certain times. */
export function MenuTimesScreen({ tenantId, data }: { tenantId: string; data: MenuEditorData }) {
  const [editing, setEditing] = useState<{ time: MenuTime | null } | null>(null);
  const { save, busy, error } = useSave();
  const confirm = useConfirm();
  const now = useNow(30_000);
  const categories = new Map(data.categories.map((c) => [c.id, c.name]));
  const dishes = new Map(data.items.map((i) => [i.id, i.name]));

  const remove = async (t: MenuTime) => {
    if (await confirm({ title: `ลบ ${t.name}`, description: "เมนูในช่วงนี้จะกลับไปขายทั้งวัน เว้นแต่อยู่ในช่วงเวลาอื่นด้วย", confirmLabel: "ลบ", tone: "danger" })) {
      await save("ลบแล้ว", () => menuApi.deleteMenuTime(tenantId, t.id));
    }
  };

  return (
    <div className="space-y-4">
      {error && <ErrorNotice message={error} />}
      {data.times.length === 0 ? (
        <EmptyState title="ทุกเมนูขายทั้งวัน" action={<Button onClick={() => setEditing({ time: null })}>เพิ่มช่วงเวลา</Button>}>เพิ่มช่วงเวลาเมื่อมีเมนูที่ขายเฉพาะบางเวลา เช่น อาหารเช้า หรือเซตกลางวัน</EmptyState>
      ) : (
        <>
          <div className="flex justify-end"><Button onClick={() => setEditing({ time: null })}><Icon name="plus" size={16} />เพิ่มช่วงเวลา</Button></div>
          {data.times.map((t) => (
            <Panel key={t.id} title={t.name} description={saleTimeText(t)}
              action={onSaleAt([t], new Date(now), "Asia/Bangkok") ? <Badge tone="success">ขายอยู่ตอนนี้</Badge> : <Badge tone="neutral">นอกเวลา</Badge>}>
              <p className="text-sm text-stone-700">
                {[...t.categoryIds.map((id) => `ทั้งหมวด ${categories.get(id) ?? "ที่ปิดไปแล้ว"}`), ...t.itemIds.map((id) => dishes.get(id) ?? "เมนูที่ลบไปแล้ว")].join(", ")}
              </p>
              <div className="mt-3 flex gap-2">
                <Button variant="secondary" size="sm" onClick={() => setEditing({ time: t })}>แก้ไข</Button>
                <Button variant="ghost" size="sm" className="text-red-700" disabled={busy} onClick={() => void remove(t)}>ลบ</Button>
              </div>
            </Panel>
          ))}
          <p className="text-sm text-stone-600">เมนูที่ตั้งเวลาไว้เองจะใช้เวลาของตัวเองแทนของหมวด นอกเวลาลูกค้าจะไม่เห็นใน QR โต๊ะ ส่วนพนักงานยังขายที่ POS ได้</p>
        </>
      )}
      {editing && <MenuTimeDialog key={editing.time?.id ?? "new"} tenantId={tenantId} time={editing.time} data={data} onClose={() => setEditing(null)} />}
    </div>
  );
}
