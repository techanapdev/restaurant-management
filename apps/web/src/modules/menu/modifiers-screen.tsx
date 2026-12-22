"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { groupRule } from "@rm/restaurant";
import { Button, EmptyState, Panel } from "@/components/ui";
import { thb } from "@/lib/format";
import * as menuApi from "./api-client";
import type { MenuItemRef, ModifierGroupEdit } from "./schema";
import { EMPTY_GROUP, ModifierGroupEditor } from "./ui/modifier-group-editor";

/** The brand's option groups (sweetness, toppings…): add, edit, and choose the items that use them. */
export function ModifiersScreen({ tenantId, groups, items }: { tenantId: string; groups: ModifierGroupEdit[]; items: MenuItemRef[] }) {
  const router = useRouter();
  const [editing, setEditing] = useState<string | "new" | null>(null);
  const itemName = new Map(items.map((i) => [i.id, i.name]));
  const done = () => {
    setEditing(null);
    router.refresh();
  };

  return (
    <div className="space-y-4">
      {editing === "new" ? (
        <Panel title="กลุ่มตัวเลือกใหม่">
          <ModifierGroupEditor initial={EMPTY_GROUP} items={items} onCancel={() => setEditing(null)}
            onSave={async (body) => { await menuApi.createModifierGroup(tenantId, body); done(); }} />
        </Panel>
      ) : (
        <Button onClick={() => setEditing("new")}>+ เพิ่มกลุ่มตัวเลือก</Button>
      )}
      {groups.length === 0 && editing !== "new" && (
        <EmptyState title="ยังไม่มีกลุ่มตัวเลือก">เช่น ความหวาน ระดับเผ็ด ท็อปปิ้ง</EmptyState>
      )}
      {groups.map((g) => (
        <Panel key={g.id} title={g.name}
          action={editing === g.id ? null : <Button size="sm" variant="secondary" onClick={() => setEditing(g.id)}>แก้ไข</Button>}>
          {editing === g.id ? (
            <ModifierGroupEditor initial={g} items={items} onCancel={() => setEditing(null)}
              onSave={async (body) => { await menuApi.updateModifierGroup(g.id, body); done(); }}
              onArchive={async () => { await menuApi.archiveModifierGroup(g.id); done(); }} />
          ) : (
            <div className="space-y-1 text-sm text-stone-600">
              <p>{groupRule(g)} · {g.options.map((o) => (o.price > 0 ? `${o.name} +${thb(o.price)}` : o.name)).join(", ")}</p>
              <p className="text-xs text-stone-500">
                ใช้กับ: {g.itemIds.length ? g.itemIds.map((id) => itemName.get(id) ?? "?").join(", ") : "ยังไม่ได้เลือกเมนู"}
              </p>
            </div>
          )}
        </Panel>
      ))}
    </div>
  );
}
