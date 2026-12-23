"use client";
import { useState } from "react";
import { Button, ErrorNotice } from "@/components/ui";
import type { BusinessType, CreatedShop, CreateShopBody, ShopTemplate } from "../schema";

const field = "mt-1 h-11 w-full rounded-lg border border-stone-300 px-3";

/** Shop name, type, plan and the owner's email. Calls `onCreate`; knows nothing of the API. */
export function CreateShopForm({ templates, plans, sellAs, initial, onCreate }: {
  templates: ShopTemplate[];
  plans: Array<{ key: string; name: string }>;
  /** "Sell as" options: our team (no id) and/or the user's partners. */
  sellAs: Array<{ id: string | null; name: string }>;
  /** What is already known; everything stays editable. */
  initial?: { name: string; slug: string; planKey?: string; ownerEmail: string };
  onCreate: (body: CreateShopBody) => Promise<CreatedShop>;
}) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [type, setType] = useState<BusinessType>(templates[0]?.businessType ?? "other");
  const template = templates.find((t) => t.businessType === type);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    const partnerId = String(f.get("sellAs") ?? "");
    setBusy(true);
    setError(null);
    try {
      await onCreate({
        name: String(f.get("name")),
        slug: String(f.get("slug")).toLowerCase(),
        planKey: String(f.get("planKey")),
        ownerEmail: String(f.get("ownerEmail")),
        businessType: type,
        firstBranchName: String(f.get("firstBranchName")),
        partnerId: partnerId || undefined,
      });
      form.reset();
    } catch (err) {
      setError(err instanceof Error ? err.message : "สร้างร้านไม่สำเร็จ");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2">
      <label className="text-sm text-stone-600">ชื่อร้าน<input name="name" defaultValue={initial?.name} required maxLength={80} className={field} /></label>
      <label className="text-sm text-stone-600">
        ชื่อในลิงก์ (a-z 0-9 -)
        <input name="slug" defaultValue={initial?.slug} required pattern="[a-z0-9][a-z0-9\-]{2,39}" className={field} placeholder="baan-suan" />
      </label>
      <label className="text-sm text-stone-600">
        ประเภทร้าน (ตั้งค่าเริ่มต้นให้ตามประเภท)
        <select name="businessType" className={field} value={type} onChange={(e) => setType(e.target.value as BusinessType)}>
          {templates.map((t) => <option key={t.businessType} value={t.businessType}>{t.name}</option>)}
        </select>
      </label>
      <label className="text-sm text-stone-600">
        แพ็กเกจ
        <select name="planKey" defaultValue={initial?.planKey} className={field}>
          {plans.map((p) => <option key={p.key} value={p.key}>{p.name}</option>)}
        </select>
      </label>
      <label className="text-sm text-stone-600">ชื่อสาขาแรก<input name="firstBranchName" required defaultValue="สาขาหลัก" maxLength={80} className={field} /></label>
      <label className="text-sm text-stone-600">อีเมลเจ้าของร้าน<input name="ownerEmail" type="email" defaultValue={initial?.ownerEmail} required className={field} /></label>
      {sellAs.length > 1 && (
        <label className="text-sm text-stone-600">
          ขายในนาม
          <select name="sellAs" className={field}>
            {sellAs.map((s) => <option key={s.id ?? "us"} value={s.id ?? ""}>{s.name}</option>)}
          </select>
        </label>
      )}
      {sellAs.length === 1 && <input type="hidden" name="sellAs" value={sellAs[0]!.id ?? ""} />}
      {template && (
        <div className="rounded-lg bg-stone-50 p-3 text-sm text-stone-600 sm:col-span-2">
          <p>{template.description}</p>
          <p className="mt-1 text-xs text-stone-500">
            หมวดเมนู: {template.categories.join(", ")} · สถานีครัว: {template.stations.join(", ")}
          </p>
        </div>
      )}
      <div className="sm:col-span-2 space-y-2">
        {error && <ErrorNotice message={error} />}
        <Button type="submit" disabled={busy}>{busy ? "กำลังสร้าง…" : "สร้างร้านและคำเชิญเจ้าของ"}</Button>
      </div>
    </form>
  );
}
