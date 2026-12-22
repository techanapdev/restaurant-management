"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Badge, Button, Dialog, EmptyState, ErrorNotice, Panel, Icon } from "@/components/ui";
import { thb } from "@/lib/format";
import * as menuApi from "./api-client";
import type { MenuEditorData, MenuEditorItem, MenuItemBody } from "./schema";
import { MenuItemEditor, NEW_ITEM } from "./ui/menu-item-editor";

type Editing = { kind: "new" } | { kind: "edit"; item: MenuEditorItem } | null;

/** The brand's menu: items by category with dine-in / takeaway / delivery prices. */
export function MenuItemsScreen({ tenantId, data }: { tenantId: string; data: MenuEditorData }) {
  const router = useRouter();
  const [editing, setEditing] = useState<Editing>(null);
  const [category, setCategory] = useState("");
  const [error, setError] = useState<string | null>(null);

  const save = async (body: MenuItemBody) => {
    if (editing?.kind === "edit") await menuApi.updateMenuItem(editing.item.id, body);
    else await menuApi.createMenuItem(tenantId, body);
    setEditing(null);
    router.refresh();
  };
  const addCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await menuApi.createMenuCategory(tenantId, category);
      setCategory("");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "เพิ่มหมวดไม่สำเร็จ");
    }
  };

  const groups = [
    ...data.categories.map((c) => ({ id: c.id, name: c.name, items: data.items.filter((i) => i.categoryId === c.id) })),
    { id: "none", name: "ไม่มีหมวด", items: data.items.filter((i) => !i.categoryId || !data.categories.some((c) => c.id === i.categoryId)) },
  ].filter((g) => g.items.length > 0 || g.id !== "none");

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <form onSubmit={addCategory} className="flex items-center gap-2">
          <input required maxLength={60} value={category} onChange={(e) => setCategory(e.target.value)}
            aria-label="ชื่อหมวดใหม่" placeholder="ชื่อหมวดใหม่ เช่น ของหวาน"
            className="h-10 w-56 rounded-lg border px-3 pointer-coarse:h-12" />
          <Button type="submit" variant="secondary">เพิ่มหมวด</Button>
        </form>
        <Button onClick={() => setEditing({ kind: "new" })}><Icon name="plus" size={16} />เพิ่มเมนู</Button>
      </div>
      {error && <ErrorNotice message={error} />}

      {data.items.length === 0 && <EmptyState title="ยังไม่มีเมนู">กด “เพิ่มเมนู” เพื่อเริ่ม</EmptyState>}
      {groups.map((g) => (
        <Panel key={g.id} title={g.name}>
          {g.items.length === 0 ? (
            <p className="text-sm text-stone-500">ยังไม่มีเมนูในหมวดนี้</p>
          ) : (
            <ul className="divide-y divide-stone-100">
              {g.items.map((i) => (
                <li key={i.id}>
                  <button type="button" onClick={() => setEditing({ kind: "edit", item: i })}
                    className="group -mx-5 flex w-[calc(100%+2.5rem)] flex-wrap items-center justify-between gap-x-4 gap-y-1 px-5 py-3 text-left hover:bg-stone-50">
                    <span className="flex items-center gap-2 font-medium">
                      {i.name} {!i.active && <Badge tone="neutral">ปิดขาย</Badge>}
                    </span>
                    <span className="flex flex-wrap items-center gap-2 text-sm tabular-nums">
                      {i.takeawayPrice !== null && <Badge tone="neutral">กลับบ้าน {thb(i.takeawayPrice)}</Badge>}
                      {i.deliveryPrice !== null && <Badge tone="neutral">เดลิเวอรี {thb(i.deliveryPrice)}</Badge>}
                      <span className="w-24 text-right font-semibold text-stone-900">{thb(i.price)}</span>
                      <Icon name="chevron-right" size={16} className="text-stone-300 group-hover:text-stone-500" />
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      ))}

      {editing && (
        <Dialog open title={editing.kind === "new" ? "เพิ่มเมนู" : `แก้ไข ${editing.item.name}`} onClose={() => setEditing(null)} className="max-w-xl">
          <MenuItemEditor
            key={editing.kind === "edit" ? editing.item.id : "new"}
            initial={editing.kind === "edit" ? editing.item : NEW_ITEM}
            data={data}
            onSave={save}
            onCancel={() => setEditing(null)}
          />
        </Dialog>
      )}
    </div>
  );
}
