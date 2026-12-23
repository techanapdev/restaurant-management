"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Badge, Button, Dialog, EmptyState, ErrorNotice, Panel, Icon } from "@/components/ui";
import { thb } from "@/lib/format";
import { uploadImage } from "@/lib/images/upload";
import * as menuApi from "./api-client";
import type { MenuEditorData, MenuEditorItem, MenuItemBody } from "./schema";
import { MenuItemEditor, NEW_ITEM, type PhotoChange } from "./ui/menu-item-editor";

type Editing = { kind: "new" } | { kind: "edit"; item: MenuEditorItem } | null;

/** The brand's menu: items by category with dine-in / takeaway / delivery prices. */
export function MenuItemsScreen({ tenantId, data }: { tenantId: string; data: MenuEditorData }) {
  const router = useRouter();
  const [editing, setEditing] = useState<Editing>(null);
  const [category, setCategory] = useState("");
  const [error, setError] = useState<string | null>(null);

  // A new item is created before its photo can be uploaded; if the photo fails, saving again
  // must update that item, not create a second one.
  const createdId = useRef<string | null>(null);
  const open = (next: Editing) => {
    if (createdId.current) router.refresh();
    createdId.current = null;
    setEditing(next);
  };
  const save = async (body: MenuItemBody, photo: PhotoChange) => {
    const existing = editing?.kind === "edit" ? editing.item.id : createdId.current;
    if (existing) await menuApi.updateMenuItem(existing, body);
    const id = existing ?? (await menuApi.createMenuItem(tenantId, body)).id;
    if (editing?.kind === "new") createdId.current = id;
    try {
      if (photo.kind === "set") await menuApi.setMenuImage(id, await uploadImage(photo.file, "menu", { tenantId, itemId: id }));
      if (photo.kind === "remove") await menuApi.removeMenuImage(id);
    } catch (err) {
      throw new Error(`บันทึกเมนูแล้ว แต่เปลี่ยนรูปไม่สำเร็จ: ${err instanceof Error ? err.message : "ลองอีกครั้ง"}`);
    }
    createdId.current = null;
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
        <Button onClick={() => open({ kind: "new" })}><Icon name="plus" size={16} />เพิ่มเมนู</Button>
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
                  <button type="button" onClick={() => open({ kind: "edit", item: i })}
                    className="group -mx-5 flex w-[calc(100%+2.5rem)] flex-wrap items-center justify-between gap-x-4 gap-y-1 px-5 py-3 text-left hover:bg-stone-50">
                    <span className="flex items-center gap-3 font-medium">
                      {i.imageUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element -- already resized WebP in Storage
                        <img src={i.imageUrl} alt="" loading="lazy" className="size-11 rounded-md object-cover" />
                      ) : (
                        <span className="grid size-11 place-items-center rounded-md bg-stone-100 text-stone-400"><Icon name="utensils" size={16} /></span>
                      )}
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
        <Dialog open title={editing.kind === "new" ? "เพิ่มเมนู" : `แก้ไข ${editing.item.name}`} onClose={() => open(null)} className="max-w-xl">
          <MenuItemEditor
            key={editing.kind === "edit" ? editing.item.id : "new"}
            initial={editing.kind === "edit" ? editing.item : NEW_ITEM}
            photo={editing.kind === "edit" ? editing.item : { imageUrl: null, hasUpload: false }}
            data={data}
            onSave={save}
            onCancel={() => open(null)}
          />
        </Dialog>
      )}
    </div>
  );
}
