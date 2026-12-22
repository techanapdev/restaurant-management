"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Badge, Button, DropdownMenu, ErrorNotice, Icon, Panel, useConfirm, useToast } from "@/components/ui";
import { thb } from "@/lib/format";
import * as discountsApi from "./api-client";
import type { DiscountSettings, Preset } from "./schema";
import { LoyaltyForm } from "./ui/loyalty-form";
import { PresetForm } from "./ui/preset-form";

const valueText = (p: Preset) => (p.kind === "percent" ? `${p.value}%` : thb(p.value));

/** Brand: preset discount buttons for checkout, and the points program. */
export function DiscountSettingsScreen({ tenantId, data }: { tenantId: string; data: DiscountSettings }) {
  const router = useRouter();
  const toast = useToast();
  const confirm = useConfirm();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);

  async function run(action: () => Promise<unknown>, done: string) {
    setBusy(true);
    setError(null);
    try {
      await action();
      setEditing(null);
      toast.success(done);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "บันทึกไม่สำเร็จ");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {error && <div className="lg:col-span-2"><ErrorNotice message={error} /></div>}
      <Panel title="ปุ่มส่วนลด">
        <p className="mb-3 text-sm text-stone-600">
          แคชเชียร์กดใช้ได้ที่หน้าเช็กบิลโดยไม่ต้องให้ผู้จัดการอนุมัติ ส่วนลดแบบใส่ยอดเองยังเป็นสิทธิ์ของผู้จัดการ
          · แบบ % คิดใหม่ทุกครั้งที่รายการในบิลเปลี่ยน
        </p>
        <ul className="mb-4 divide-y divide-stone-100">
          {data.presets.map((p) => (
            <li key={p.id} className="py-3">
              {editing === p.id ? (
                <PresetForm initial={p} busy={busy} submitLabel="บันทึก"
                  onSave={(body) => void run(() => discountsApi.updatePreset(p.id, body), "บันทึกแล้ว")}>
                  <Button variant="ghost" onClick={() => setEditing(null)}>ยกเลิก</Button>
                </PresetForm>
              ) : (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{p.name}</span>
                  <span className="text-sm tabular-nums text-stone-600">{valueText(p)}</span>
                  {!p.active && <Badge>ซ่อน</Badge>}
                  {data.canEditPresets && (
                    <span className="ml-auto flex items-center gap-1">
                      <Button size="sm" variant="ghost" disabled={busy} onClick={() => setEditing(p.id)}>
                        <Icon name="edit" size={15} />แก้ไข
                      </Button>
                      <DropdownMenu
                        label={`ตัวเลือกเพิ่มเติม ${p.name}`}
                        triggerClassName="grid size-8 place-items-center rounded-lg text-stone-500 hover:bg-stone-100 aria-expanded:bg-stone-100 pointer-coarse:size-11"
                        trigger={<Icon name="more" size={18} />}
                        items={[
                          {
                            label: p.active ? "ซ่อนจากหน้าเช็กบิล" : "แสดงที่หน้าเช็กบิล",
                            disabled: busy,
                            onSelect: () => void run(() => discountsApi.updatePreset(p.id, { ...p, active: !p.active }), p.active ? "ซ่อนแล้ว" : "แสดงแล้ว"),
                          },
                          { kind: "separator" },
                          {
                            label: "ลบปุ่มนี้",
                            icon: "trash",
                            tone: "danger",
                            disabled: busy,
                            onSelect: async () => {
                              const ok = await confirm({
                                title: `ลบปุ่ม “${p.name}”?`,
                                description: "แคชเชียร์จะไม่เห็นปุ่มนี้อีก บิลที่ใช้ไปแล้วไม่เปลี่ยน ถ้าแค่พักไว้ให้ใช้ “ซ่อน” แทน",
                                confirmLabel: "ลบปุ่ม",
                                tone: "danger",
                              });
                              if (ok) void run(() => discountsApi.deletePreset(p.id), "ลบแล้ว");
                            },
                          },
                        ]}
                      />
                    </span>
                  )}
                </div>
              )}
            </li>
          ))}
          {data.presets.length === 0 && <li className="py-3 text-sm text-stone-500">ยังไม่มีปุ่มส่วนลด</li>}
        </ul>
        {data.canEditPresets && (
          <PresetForm key={data.presets.length} busy={busy} submitLabel="+ เพิ่มปุ่ม"
            onSave={(body) => void run(() => discountsApi.createPreset(tenantId, { ...body, sort: data.presets.length }), "เพิ่มแล้ว")} />
        )}
      </Panel>

      <Panel title="แต้มสะสมสมาชิก">
        <LoyaltyForm initial={data.loyalty} busy={busy} disabled={!data.canEditLoyalty}
          onSave={(body) => void run(() => discountsApi.saveLoyalty(tenantId, body), "บันทึกแล้ว")} />
      </Panel>
    </div>
  );
}
