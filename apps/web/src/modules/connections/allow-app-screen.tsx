"use client";
import { useState } from "react";
import type { Scope } from "@rm/platform/oauth";
import { Button, Card, EmptyState, ErrorNotice, Field, Icon, Select, Switch } from "@/components/ui";
import * as connectionsApi from "./api-client";
import { KNOWN_APP_SITES, READ_LINES, WRITE_SCOPES } from "./constants";
import type { AppRequest } from "./schema";
import { BranchField } from "./ui/branch-field";

interface Shop { id: string; name: string; branches: Array<{ id: string; name: string }> }

/** The owner decides whether an AI app may use the shop, and how much of it. */
export function AllowAppScreen({ app, shops, asked, request, declineHref, email, signOut }: {
  app: { name: string; site: string; returnsTo: string; onThisComputer: boolean };
  shops: Shop[];
  /** What the app would like; the owner gives reading, and the rest one by one. */
  asked: Scope[];
  request: AppRequest;
  declineHref: string;
  email: string;
  signOut: (form: FormData) => Promise<void>;
}) {
  const [shopId, setShopId] = useState(shops[0]?.id ?? "");
  const [branchId, setBranchId] = useState<string | null>(null);
  const [allowed, setAllowed] = useState<Scope[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const shop = shops.find((s) => s.id === shopId);
  const offered = WRITE_SCOPES.filter((w) => asked.includes(w.scope) && !(w.wholeShop && branchId !== null));
  const known = KNOWN_APP_SITES.includes(app.site);

  async function allow() {
    setBusy(true);
    setError(null);
    try {
      const { location } = await connectionsApi.allowApp(shopId, { branchId, request, allowed });
      window.location.assign(location); // stays busy until the app opens
    } catch (err) {
      setError(err instanceof Error ? err.message : "เชื่อมไม่สำเร็จ ลองอีกครั้ง");
      setBusy(false);
    }
  }

  return (
    <Card className="space-y-6 p-6">
      <div>
        <h1 className="text-2xl font-semibold text-stone-900">ให้ {app.name} ใช้ข้อมูลร้าน?</h1>
        <p className="mt-1 text-stone-600">แอปจาก {app.site} {app.onThisComputer ? "ซึ่งทำงานอยู่บนเครื่องนี้" : `เมื่ออนุญาตจะกลับไปที่ ${app.returnsTo}`}</p>
      </div>
      {!known && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">เราไม่รู้จักแอปนี้ ชื่อที่เห็นแอปเป็นคนตั้งเอง อนุญาตเฉพาะเมื่อคุณเป็นคนเริ่มเชื่อมและเชื่อถือ {app.site}</p>}
      {known && app.onThisComputer && <p className="rounded-lg bg-stone-100 p-3 text-sm text-stone-700">อนุญาตเฉพาะเมื่อคุณเพิ่งเริ่มเชื่อมจากโปรแกรมบนเครื่องนี้เอง</p>}

      {!shop ? (
        <EmptyState icon="user" title="บัญชีนี้ไม่ได้เป็นเจ้าของร้าน">เฉพาะเจ้าของร้านเท่านั้นที่เชื่อมแอป AI ได้</EmptyState>
      ) : (
        <>
          {error && <ErrorNotice message={error} />}
          <div className="space-y-4">
            {shops.length > 1 ? (
              <Field label="ร้าน"><Select value={shopId} onChange={(e) => { setShopId(e.target.value); setBranchId(null); }} options={shops.map((s) => ({ value: s.id, label: s.name }))} /></Field>
            ) : <p className="font-medium text-stone-900">{shop.name}</p>}
            <BranchField branches={shop.branches} value={branchId} onChange={setBranchId} />
          </div>
          <ul className="space-y-2 text-sm text-stone-700">
            {READ_LINES.map((line) => <li key={line} className="flex gap-2"><Icon name="check" size={18} className="mt-0.5 shrink-0 text-brand-700" />{line}</li>)}
            {offered.length === 0 && <li className="flex gap-2"><Icon name="check" size={18} className="mt-0.5 shrink-0 text-brand-700" />แก้อะไรในร้านไม่ได้</li>}
          </ul>
          {offered.length > 0 && (
            <fieldset className="space-y-3 border-t border-stone-200 pt-4">
              <legend className="sr-only">สิทธิ์แก้ไข</legend>
              <p className="text-sm font-medium text-stone-900">ให้แก้ร้านแทนด้วยไหม</p>
              {offered.map((w) => (
                <div key={w.scope}>
                  <Switch label={w.label} checked={allowed.includes(w.scope)} onChange={(on) => setAllowed((now) => (on ? [...now, w.scope] : now.filter((s) => s !== w.scope)))} />
                  <p className="text-sm text-stone-600">{w.hint}</p>
                </div>
              ))}
              <p className="text-sm text-stone-600">เรื่องเล็กแอปแก้ได้ทันทีเมื่อคุณสั่งในแชต และเราแจ้งเตือนทุกครั้ง เรื่องใหญ่ เช่น ราคาเปลี่ยนเกิน 30% หรือเกิน 20 เมนู ต้องให้คุณอนุมัติในระบบนี้ก่อน ทุกอย่างย้อนกลับได้ภายใน 7 วัน</p>
            </fieldset>
          )}
          <p className="text-sm text-stone-600">ข้อมูลที่แอปอ่านจะไปอยู่กับผู้ให้บริการ AI รายนั้น ยกเลิกได้ทุกเมื่อที่หน้า เชื่อมระบบอื่น</p>
          <div className="flex flex-col gap-3 sm:flex-row-reverse">
            <Button size="lg" className="sm:flex-1" onClick={allow} disabled={busy}>{busy ? "กำลังเชื่อม…" : "อนุญาต"}</Button>
            <Button size="lg" variant="secondary" className="sm:flex-1" disabled={busy} onClick={() => window.location.assign(declineHref)}>ไม่อนุญาต</Button>
          </div>
        </>
      )}
      <form action={signOut} className="flex flex-wrap items-center gap-x-2 border-t border-stone-200 pt-4 text-sm text-stone-600">
        <input type="hidden" name="next" value={`/oauth/authorize?${new URLSearchParams(Object.entries(request).filter(([, v]) => v !== undefined))}`} />
        <span className="min-w-0 truncate">เข้าสู่ระบบด้วย {email}</span>
        <button type="submit" className="min-h-11 font-medium text-brand-800 underline underline-offset-2">ใช้บัญชีอื่น</button>
      </form>
    </Card>
  );
}
