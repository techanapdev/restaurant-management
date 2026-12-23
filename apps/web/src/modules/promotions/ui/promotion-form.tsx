"use client";
import { useState } from "react";
import { Button, ErrorNotice, Field, Input, Select, Switch } from "@/components/ui";
import { ImagePicker } from "@/components/image-picker";
import { menuImageUrl } from "@/lib/images/urls";
import { AUDIENCES, AUDIENCE_HINT, AUDIENCE_LABEL, type Audience } from "../constants";
import type { Promotion, PromotionBody } from "../schema";

/** "2026-12-22T10:00:00+07:00" ⇄ the value of a datetime-local input, in Bangkok time. */
const BKK = 7 * 3600_000;
export const toLocalInput = (iso: string | null) => (iso ? new Date(new Date(iso).getTime() + BKK).toISOString().slice(0, 16) : "");
const fromLocalInput = (v: string) => (v ? `${v}:00+07:00` : null);
const num = (v: string) => (v.trim() === "" ? null : Number(v));

interface Props {
  /** Resize and upload a picture; resolves to its path. */
  uploadPicture: (file: File) => Promise<string>;
  branches: ReadonlyArray<{ id: string; name: string }>;
  /** The shop's levels, lowest first. */
  tiers: ReadonlyArray<{ id: string; name: string }>;
  /** Editing this one; otherwise a new promotion (optionally of a given type). */
  initial?: Promotion;
  audience?: Audience;
  busy: boolean;
  error: string | null;
  onSubmit: (body: PromotionBody) => void;
  onCancel: () => void;
}

/** Every rule a promotion has; the database enforces the same ones at the counter. */
export function PromotionForm({ branches, tiers, initial, audience: presetAudience, busy, error, uploadPicture, onSubmit, onCancel }: Props) {
  const [f, setF] = useState(() => ({
    name: initial?.name ?? "",
    description: initial?.description ?? "",
    audience: initial?.audience ?? presetAudience ?? ("code" as Audience),
    kind: initial?.kind ?? ("percent" as "percent" | "amount"),
    value: initial ? String(initial.value) : "",
    maxDiscount: initial?.maxDiscount != null ? String(initial.maxDiscount) : "",
    minSubtotal: initial?.minSubtotal ? String(initial.minSubtotal) : "",
    startsAt: toLocalInput(initial?.startsAt ?? null),
    endsAt: toLocalInput(initial?.endsAt ?? null),
    usageLimit: initial?.usageLimit != null ? String(initial.usageLimit) : "",
    perCustomerLimit: initial?.perCustomerLimit != null ? String(initial.perCustomerLimit) : "",
    membersOnly: initial?.membersOnly ?? false,
    minTierId: initial?.minTierId ?? "",
    showToMembers: initial?.showToMembers ?? false,
    combineWithDiscount: initial?.combineWithDiscount ?? false,
    combineWithPoints: initial?.combineWithPoints ?? true,
    branchIds: initial?.branchIds ?? ([] as string[]),
    active: initial?.active ?? true,
    imagePath: initial?.imagePath ?? null,
  }));
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }));
  const referral = f.audience.startsWith("referral");
  const valueOk = Number(f.value) > 0 && (f.kind === "amount" || Number(f.value) <= 100);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    onSubmit({
      name: f.name.trim(),
      description: f.description.trim() || null,
      audience: f.audience,
      kind: f.kind,
      value: Number(f.value),
      maxDiscount: f.kind === "percent" ? num(f.maxDiscount) : null,
      minSubtotal: num(f.minSubtotal) ?? 0,
      startsAt: fromLocalInput(f.startsAt),
      endsAt: fromLocalInput(f.endsAt),
      usageLimit: num(f.usageLimit),
      perCustomerLimit: num(f.perCustomerLimit),
      membersOnly: referral || f.membersOnly || f.minTierId !== "",
      minTierId: referral ? null : f.minTierId || null,
      showToMembers: f.audience === "code" && f.showToMembers,
      combineWithDiscount: f.combineWithDiscount,
      combineWithPoints: f.combineWithPoints,
      branchIds: f.branchIds,
      active: f.active,
      imagePath: f.imagePath,
    });
  }

  return (
    <form onSubmit={submit} className="space-y-5">
      <Field label="ประเภท" hint={AUDIENCE_HINT[f.audience]}>
        <Select value={f.audience} disabled={Boolean(initial)} onChange={(e) => set("audience", e.target.value as Audience)}
          options={AUDIENCES.map((a) => ({ value: a, label: AUDIENCE_LABEL[a] }))} />
      </Field>
      <Field label="ชื่อโปรโมชัน" hint="พนักงานและลูกค้าเห็นชื่อนี้ตอนใช้">
        <Input value={f.name} onChange={(e) => set("name", e.target.value)} maxLength={60} required />
      </Field>

      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="ลดแบบ">
          <Select value={f.kind} onChange={(e) => set("kind", e.target.value as "percent" | "amount")}
            options={[{ value: "percent", label: "เปอร์เซ็นต์" }, { value: "amount", label: "จำนวนบาท" }]} />
        </Field>
        <Field label={f.kind === "percent" ? "ลดกี่ %" : "ลดกี่บาท"} error={f.value && !valueOk ? "ตรวจตัวเลขอีกครั้ง" : undefined}>
          <Input type="number" inputMode="decimal" min={0.01} max={f.kind === "percent" ? 100 : undefined} step="0.01"
            value={f.value} onChange={(e) => set("value", e.target.value)} required />
        </Field>
        {f.kind === "percent" && (
          <Field label="ลดสูงสุด (บาท)" hint="เว้นว่าง = ไม่จำกัด">
            <Input type="number" inputMode="decimal" min={0.01} step="0.01" value={f.maxDiscount} onChange={(e) => set("maxDiscount", e.target.value)} />
          </Field>
        )}
      </div>

      <fieldset className="space-y-4 rounded-xl border border-stone-200 p-4">
        <legend className="px-1 text-sm font-semibold text-stone-800">เงื่อนไข</legend>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="ยอดขั้นต่ำ (บาท)" hint="ก่อนหักส่วนลด">
            <Input type="number" inputMode="decimal" min={0} step="0.01" value={f.minSubtotal} onChange={(e) => set("minSubtotal", e.target.value)} />
          </Field>
          {tiers.length > 0 && !referral ? (
            <Field label="ระดับสมาชิก" hint="ตรวจระดับตอนใช้ที่หน้าเช็กบิล">
              <Select value={f.minTierId} onChange={(e) => set("minTierId", e.target.value)}
                options={[{ value: "", label: "ทุกระดับ" }, ...tiers.map((t) => ({ value: t.id, label: `${t.name} ขึ้นไป` }))]} />
            </Field>
          ) : <div />}
          <Field label="เริ่ม" hint="เว้นว่าง = เริ่มทันที">
            <Input type="datetime-local" value={f.startsAt} onChange={(e) => set("startsAt", e.target.value)} />
          </Field>
          <Field label="สิ้นสุด" hint="เว้นว่าง = ไม่มีวันหมด" error={f.startsAt && f.endsAt && f.endsAt <= f.startsAt ? "ต้องหลังวันเริ่ม" : undefined}>
            <Input type="datetime-local" value={f.endsAt} onChange={(e) => set("endsAt", e.target.value)} />
          </Field>
          <Field label="ใช้ได้ทั้งหมดกี่ครั้ง" hint="นับเฉพาะบิลที่จ่ายแล้ว เว้นว่าง = ไม่จำกัด">
            <Input type="number" inputMode="numeric" min={1} step={1} value={f.usageLimit} onChange={(e) => set("usageLimit", e.target.value)} />
          </Field>
          <Field label="สมาชิกหนึ่งคนใช้ได้กี่ครั้ง" hint="เว้นว่าง = ไม่จำกัด">
            <Input type="number" inputMode="numeric" min={1} step={1} value={f.perCustomerLimit} onChange={(e) => set("perCustomerLimit", e.target.value)} />
          </Field>
        </div>
        <div className="flex flex-col items-start gap-3">
          <Switch label={referral ? "สำหรับสมาชิกเท่านั้น (บังคับสำหรับชวนเพื่อน)" : "สำหรับสมาชิกเท่านั้น"}
            checked={referral || f.membersOnly || f.minTierId !== ""} disabled={referral || f.minTierId !== ""} onChange={(v) => set("membersOnly", v)} />
          <Switch label="ใช้ร่วมกับปุ่มส่วนลดหรือส่วนลดที่ผู้จัดการให้ได้" checked={f.combineWithDiscount} onChange={(v) => set("combineWithDiscount", v)} />
          <Switch label="ใช้ร่วมกับแต้มสะสมได้" checked={f.combineWithPoints} onChange={(v) => set("combineWithPoints", v)} />
        </div>
        {branches.length > 1 && (
          <div>
            <p className="text-sm font-medium text-stone-700">สาขาที่ใช้ได้</p>
            <p className="text-xs text-stone-500">ไม่เลือกเลย = ทุกสาขา</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {branches.map((b) => {
                const on = f.branchIds.includes(b.id);
                return (
                  <button key={b.id} type="button" aria-pressed={on}
                    onClick={() => set("branchIds", on ? f.branchIds.filter((x) => x !== b.id) : [...f.branchIds, b.id])}
                    className={`h-10 rounded-lg px-4 text-sm ring-1 ${on ? "bg-stone-900 text-white ring-stone-900" : "bg-white text-stone-700 ring-stone-300 hover:bg-stone-50"}`}>
                    {b.name}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </fieldset>

      <Field label="รายละเอียด (ไม่บังคับ)" hint="เช่น ใช้ได้เฉพาะทานที่ร้าน">
        <Input value={f.description} onChange={(e) => set("description", e.target.value)} maxLength={300} />
      </Field>
      <div className="space-y-2">
        <p className="text-sm font-medium text-stone-700">รูปโปรโมชัน (ไม่บังคับ)</p>
        <ImagePicker label="รูปโปรโมชัน" shape="wide" imageUrl={f.imagePath && menuImageUrl(f.imagePath)}
          onPick={async (file) => set("imagePath", await uploadPicture(file))} onRemove={async () => set("imagePath", null)} />
        <p className="text-xs text-stone-500">แสดงในหน้าสมาชิก LINE</p>
      </div>
      {f.audience === "code" && (
        <div><Switch label="แสดงในหน้าสมาชิก LINE" checked={f.showToMembers} onChange={(v) => set("showToMembers", v)} /></div>
      )}
      <div><Switch label="เปิดใช้งาน" checked={f.active} onChange={(v) => set("active", v)} /></div>

      {error && <ErrorNotice message={error} />}
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={onCancel} disabled={busy}>ยกเลิก</Button>
        <Button type="submit" loading={busy} disabled={!f.name.trim() || !valueOk}>{initial ? "บันทึก" : "สร้างโปรโมชัน"}</Button>
      </div>
    </form>
  );
}
