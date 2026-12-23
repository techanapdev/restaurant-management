"use client";
import { useState } from "react";
import { MENU_BUTTON_LABEL } from "@rm/platform/line";
import { Badge, Button, Dialog, ErrorNotice, useConfirm, useToast } from "@/components/ui";
import { num } from "@/lib/format";
import { menuImageUrl } from "@/lib/images/urls";
import { useSave } from "@/hooks/use-save";
import * as tiersApi from "../api-client";
import type { TiersPage } from "../schema";
import { MenuEditor } from "./menu-editor";

interface Slot { tierId: string | null; label: string }

/** The menu under the shop's LINE chat: everyone's, and one per level. */
export function LineMenus({ tenantId, data }: { tenantId: string; data: TiersPage }) {
  const toast = useToast();
  const confirm = useConfirm();
  const { save, busy, error, clear } = useSave();
  const [editing, setEditing] = useState<Slot | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const close = () => { if (!busy) { clear(); setEditing(null); } };
  const slots: Slot[] = [{ tierId: null, label: "ทุกคน" }, ...data.tiers.map((t) => ({ tierId: t.id, label: t.name }))];

  /** Give members the menu of their level, 500 at a time. */
  async function sync(quiet: boolean) {
    setSyncing(true);
    setSyncError(null);
    let changed = 0;
    try {
      for (let more = true; more;) {
        const r = await tiersApi.syncMenus(tenantId);
        changed += r.changed;
        more = r.more;
        if (r.failed) setSyncError("LINE ยังไม่รับการเปลี่ยนเมนูบางส่วน กดปรับเมนูอีกครั้งภายหลัง");
      }
      if (changed > 0) toast.success(`เปลี่ยนเมนูให้สมาชิกแล้ว ${num(changed)} คน`);
      else if (!quiet) toast.info("สมาชิกทุกคนได้เมนูตรงระดับแล้ว");
    } catch (err) {
      setSyncError(err instanceof Error ? err.message : "ปรับเมนูไม่สำเร็จ");
    } finally {
      setSyncing(false);
    }
  }

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-stone-900">เมนูใน LINE ของร้าน</h2>
          <p className="text-sm text-stone-600">แถบเมนูใต้ห้องแชต ระดับที่ไม่ได้ตั้งไว้จะเห็นเมนูของทุกคน</p>
        </div>
        {data.lineReady && data.menus.some((m) => m.tierId) && <Button size="sm" variant="secondary" loading={syncing} onClick={() => void sync(false)}>ปรับเมนูให้ตรงระดับ</Button>}
      </div>
      {!data.lineReady && <p className="text-sm text-stone-500">ทำเมนูได้เมื่อเจ้าของร้านเชื่อมทั้ง LIFF และ Messaging API ที่หน้า “เชื่อม LINE”</p>}
      {(syncError ?? (editing === null ? error : null)) && <ErrorNotice message={(syncError ?? error)!} />}
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {slots.map((s) => {
          const menu = data.menus.find((m) => m.tierId === s.tierId);
          return (
            <li key={s.tierId ?? "all"} className="space-y-3 rounded-xl border border-stone-200 bg-white p-4">
              <p className="flex items-center justify-between gap-2 font-medium">{s.label}{menu && <Badge tone="success">ใช้อยู่</Badge>}</p>
              {menu ? (
                // eslint-disable-next-line @next/next/no-img-element -- public picture from Storage, already resized
                <img src={menuImageUrl(menu.imagePath)} alt={`เมนู ${s.label}: ${menu.buttons.map((b) => MENU_BUTTON_LABEL[b]).join(" ")}`} loading="lazy" className="aspect-[2500/1686] w-full rounded-lg ring-1 ring-stone-200" />
              ) : <p className="grid aspect-[2500/1686] place-items-center rounded-lg bg-stone-50 text-sm text-stone-500">{s.tierId ? "ใช้เมนูของทุกคน" : "ยังไม่มีเมนู"}</p>}
              <div className="flex gap-2">
                <Button size="sm" variant="secondary" disabled={!data.lineReady || busy} onClick={() => { clear(); setEditing(s); }}>{menu ? "ทำใหม่" : "ทำเมนู"}</Button>
                {menu && (
                  <Button size="sm" variant="ghost" disabled={busy} onClick={async () => {
                    if (!(await confirm({ title: `ลบเมนู “${s.label}”?`, description: "เมนูจะหายจาก LINE ของร้าน", confirmLabel: "ลบเมนู", tone: "danger" }))) return;
                    if (await save("ลบเมนูแล้ว", () => tiersApi.deleteMenu(menu.id)) && s.tierId) await sync(true);
                  }}>ลบ</Button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      <Dialog open={editing !== null} onClose={close} size="lg" title={editing ? `เมนู LINE: ${editing.label}` : ""}>
        {editing && (
          <MenuEditor tenantId={tenantId} shop={data.shop} tierName={editing.tierId && editing.label} buttons={data.menus.find((m) => m.tierId === editing.tierId)?.buttons}
            busy={busy} error={error} onCancel={close}
            onSave={(make) => void save("ตั้งเมนูใน LINE แล้ว", async () => tiersApi.saveMenu(tenantId, { tierId: editing.tierId, ...(await make()) })).then((ok) => {
              if (!ok) return;
              setEditing(null);
              if (editing.tierId) void sync(true);
            })} />
        )}
      </Dialog>
    </section>
  );
}
