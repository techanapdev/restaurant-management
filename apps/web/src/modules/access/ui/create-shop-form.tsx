"use client";
import { useRef, useState } from "react";
import { Button, Dialog, ErrorNotice } from "@/components/ui";
import type { BusinessType, CreatedShop, CreateShopBody, ShopDraft, ShopDraftBody, ShopTemplate } from "../schema";

const field = "mt-1 h-11 w-full rounded-lg border border-stone-300 px-3";

/**
 * Shop name, type, plan and the owner's email. Calls `onCreate`; knows nothing of the API.
 * With `onSave` it edits a draft: it can be kept unfinished, and creating asks for confirmation first.
 */
export function CreateShopForm({ templates, plans, sellAs, initial, onCreate, onSave }: {
  templates: ShopTemplate[];
  plans: Array<{ key: string; name: string; published: boolean }>;
  /** "Sell as" options: our team (no id) and/or the user's partners. */
  sellAs: Array<{ id: string | null; name: string }>;
  /** What is already known; everything stays editable. */
  initial?: Pick<ShopDraft, "name" | "slug" | "planKey" | "businessType" | "ownerEmail" | "firstBranchName">;
  onCreate: (body: CreateShopBody) => Promise<CreatedShop>;
  onSave?: (body: ShopDraftBody) => Promise<unknown>;
}) {
  const ref = useRef<HTMLFormElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<"create" | "save" | null>(null);
  const [asking, setAsking] = useState<CreateShopBody | null>(null);
  const [type, setType] = useState<BusinessType | "">(initial ? initial.businessType ?? "" : templates[0]?.businessType ?? "other");
  const template = templates.find((t) => t.businessType === type);

  function read() {
    const f = new FormData(ref.current!);
    const text = (name: string) => String(f.get(name) ?? "").trim();
    return {
      name: text("name"),
      slug: text("slug").toLowerCase(),
      planKey: text("planKey"),
      ownerEmail: text("ownerEmail"),
      firstBranchName: text("firstBranchName"),
      partnerId: text("sellAs") || undefined,
    };
  }

  async function run(kind: "create" | "save", action: () => Promise<unknown>) {
    setBusy(kind);
    setError(null);
    try {
      await action();
      if (kind === "create") ref.current?.reset();
    } catch (err) {
      setError(err instanceof Error ? err.message : kind === "create" ? "สร้างร้านไม่สำเร็จ" : "บันทึกไม่สำเร็จ");
    } finally {
      setBusy(null);
      setAsking(null);
    }
  }

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!type) return;
    const body = { ...read(), businessType: type };
    if (onSave) setAsking(body);
    else void run("create", () => onCreate(body));
  }

  function save() {
    void run("save", () => onSave!({ ...read(), businessType: type || undefined })); // who sells it is chosen when creating
  }

  return (
    <form ref={ref} onSubmit={submit} className="grid gap-3 sm:grid-cols-2">
      <label className="text-sm text-stone-600">ชื่อร้าน<input name="name" defaultValue={initial?.name} required maxLength={80} className={field} /></label>
      <label className="text-sm text-stone-600">
        ชื่อในลิงก์ (a-z 0-9 -)
        <input name="slug" defaultValue={initial?.slug} required pattern="[a-z0-9][a-z0-9\-]{2,39}" className={field} placeholder="baan-suan" />
      </label>
      <label className="text-sm text-stone-600">
        ประเภทร้าน (ตั้งค่าเริ่มต้นให้ตามประเภท)
        <select name="businessType" required className={field} value={type} onChange={(e) => setType(e.target.value as BusinessType)}>
          {initial && !initial.businessType && <option value="" disabled>เลือกประเภทร้าน</option>}
          {templates.map((t) => <option key={t.businessType} value={t.businessType}>{t.name}</option>)}
        </select>
      </label>
      <label className="text-sm text-stone-600">
        แพ็กเกจ
        <select name="planKey" defaultValue={initial?.planKey} className={field}>
          {plans.map((p) => <option key={p.key} value={p.key}>{p.name}{!p.published && " (ซ่อนอยู่)"}</option>)}
        </select>
      </label>
      <label className="text-sm text-stone-600">ชื่อสาขาแรก<input name="firstBranchName" required defaultValue={initial?.firstBranchName ?? "สาขาหลัก"} maxLength={80} className={field} /></label>
      <label className="text-sm text-stone-600">อีเมลเจ้าของร้าน<input name="ownerEmail" type="email" defaultValue={initial?.ownerEmail ?? ""} required className={field} /></label>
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
        <div className="flex flex-wrap gap-2">
          {onSave && <Button variant="secondary" loading={busy === "save"} disabled={busy !== null} onClick={save}>บันทึกร่าง</Button>}
          <Button type="submit" loading={busy === "create"} disabled={busy !== null}>{onSave ? "ตรวจแล้ว สร้างร้าน" : "สร้างร้านและคำเชิญเจ้าของ"}</Button>
        </div>
      </div>
      {asking && (
        <Dialog open title={`สร้างร้าน ${asking.name}?`} description="ระบบไม่ส่งอะไรถึงลูกค้าเอง หลังสร้างแล้วคุณคัดลอกลิงก์เชิญไปส่งเจ้าของร้าน" onClose={() => setAsking(null)}
          footer={<>
            <Button variant="secondary" disabled={busy !== null} onClick={() => setAsking(null)}>กลับไปแก้</Button>
            <Button loading={busy === "create"} onClick={() => void run("create", () => onCreate(asking))}>ยืนยันสร้างร้าน</Button>
          </>}>
          <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 text-sm">
            {([["ประเภท", template?.name], ["แพ็กเกจ", plans.find((p) => p.key === asking.planKey)?.name], ["ชื่อในลิงก์", asking.slug],
              ["สาขาแรก", asking.firstBranchName], ["อีเมลเจ้าของร้าน", asking.ownerEmail]] as const).map(([k, v]) => (
              <div key={k} className="contents"><dt className="text-stone-500">{k}</dt><dd className="break-words text-stone-900">{v}</dd></div>
            ))}
          </dl>
        </Dialog>
      )}
    </form>
  );
}
