"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Badge, Button, Dialog, ErrorNotice, Input, useToast } from "@/components/ui";
import { thb } from "@/lib/format";
import { menuImageUrl } from "@/lib/images/urls";
import { LineCouponSender } from "@/modules/line/coupon-sender";
import * as promoApi from "../api-client";
import { AUDIENCE_LABEL, STATE_LABEL, describeDiscount, promotionState, type PromotionState } from "../constants";
import type { Promotion } from "../schema";

const STATE_TONE: Record<PromotionState, "success" | "info" | "neutral" | "danger"> = {
  active: "success", scheduled: "info", ended: "neutral", off: "neutral",
};
const day = (iso: string) =>
  new Intl.DateTimeFormat("th-TH", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Bangkok" }).format(new Date(iso));

/** One promotion: what it gives, its rules, how often it was used, and its codes. */
export function PromotionCard({ promotion: p, branches, tiers, onEdit }: {
  promotion: Promotion;
  tiers: ReadonlyArray<{ id: string; name: string }>;
  branches: ReadonlyArray<{ id: string; name: string }>;
  onEdit: () => void;
}) {
  const state = promotionState(p);
  const rules = [
    p.minSubtotal > 0 && `ยอดขั้นต่ำ ${thb(p.minSubtotal)}`,
    p.startsAt && `เริ่ม ${day(p.startsAt)}`,
    p.endsAt && `ถึง ${day(p.endsAt)}`,
    p.perCustomerLimit && `คนละ ${p.perCustomerLimit} ครั้ง`,
    p.membersOnly && (p.minTierId ? `ระดับ ${tiers.find((t) => t.id === p.minTierId)?.name ?? "?"} ขึ้นไป` : "เฉพาะสมาชิก"),
    p.showToMembers && "แสดงในหน้าสมาชิก LINE",
    !p.combineWithDiscount && "ไม่ร่วมกับส่วนลดอื่น",
    !p.combineWithPoints && "ไม่ร่วมกับแต้ม",
    p.branchIds.length > 0 && `สาขา: ${branches.filter((b) => p.branchIds.includes(b.id)).map((b) => b.name).join(", ")}`,
  ].filter(Boolean) as string[];

  return (
    <article className="border-t border-stone-300 py-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 gap-4">
          {/* eslint-disable-next-line @next/next/no-img-element -- public picture from Storage, already resized */}
          {p.imagePath && <img src={menuImageUrl(p.imagePath)} alt="" loading="lazy" className="h-16 w-28 shrink-0 rounded-lg object-cover" />}
          <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-base font-semibold text-stone-900">{p.name}</h3>
            <Badge tone={STATE_TONE[state]}>{STATE_LABEL[state]}</Badge>
          </div>
          <p className="mt-1 text-sm text-stone-700">{describeDiscount(p)} · {AUDIENCE_LABEL[p.audience]}</p>
          {rules.length > 0 && <p className="mt-1 text-sm text-stone-500">{rules.join(" · ")}</p>}
          {p.description && <p className="mt-1 text-sm text-stone-500">{p.description}</p>}
          </div>
        </div>
        <div className="flex items-center gap-3">
          <p className="text-right text-sm text-stone-600">
            ใช้แล้ว <span className="font-semibold tabular-nums text-stone-900">{p.uses.toLocaleString("th-TH")}</span>
            {p.usageLimit && <span> / {p.usageLimit.toLocaleString("th-TH")}</span>} ครั้ง
          </p>
          <Button size="sm" variant="secondary" onClick={onEdit}>แก้ไข</Button>
        </div>
      </div>
      {p.audience === "code" && <SharedCodes promotion={p} />}
      {p.audience === "coupon" && <Coupons promotion={p} tiers={tiers} />}
      {p.audience === "referral_reward" && p.coupons.issued > 0 && (
        <p className="mt-4 text-sm text-stone-600">ออกคูปองรางวัลให้คนชวนแล้ว {p.coupons.issued} ใบ ยังไม่ใช้ {p.coupons.unused} ใบ</p>
      )}
    </article>
  );
}

function SharedCodes({ promotion: p }: { promotion: Promotion }) {
  const router = useRouter();
  const toast = useToast();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await promoApi.addCode(p.id, { code: code.trim().toUpperCase(), maxUses: null });
      toast.success("เพิ่มโค้ดแล้ว");
      setCode("");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "เพิ่มโค้ดไม่สำเร็จ");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-4 border-t border-stone-100 pt-4">
      {p.codes.length === 0 ? (
        <p className="text-sm text-amber-800">ยังไม่มีโค้ด เพิ่มโค้ดเพื่อให้ลูกค้าใช้ได้</p>
      ) : (
        <ul className="flex flex-wrap gap-2">
          {p.codes.map((c) => (
            <li key={c.id} className="rounded-lg bg-stone-100 px-3 py-1.5 text-sm">
              <span className="font-mono font-semibold tracking-wider">{c.code}</span>
              <span className="ml-2 text-stone-500">ใช้ {c.uses}{c.maxUses ? `/${c.maxUses}` : ""}</span>
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={add} className="mt-3 flex flex-wrap items-start gap-2">
        <div className="w-48">
          <Input aria-label="โค้ดใหม่" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="เช่น SAVE50"
            maxLength={20} className="font-mono uppercase" />
        </div>
        <Button type="submit" variant="secondary" loading={busy} disabled={code.trim().length < 4}>เพิ่มโค้ด</Button>
      </form>
      {error && <div className="mt-2"><ErrorNotice message={error} /></div>}
    </div>
  );
}

function Coupons({ promotion: p, tiers }: { promotion: Promotion; tiers: ReadonlyArray<{ id: string; name: string }> }) {
  const router = useRouter();
  const [count, setCount] = useState("20");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [issued, setIssued] = useState<string[] | null>(null);
  const n = Math.trunc(Number(count));
  const ok = n >= 1 && n <= 500;

  async function issue(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      setIssued((await promoApi.issueCoupons(p.id, n)).codes);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "ออกคูปองไม่สำเร็จ");
    } finally {
      setBusy(false);
    }
  }

  function download(codes: string[]) {
    const csv = "\uFEFFcode,promotion\n" + codes.map((c) => `${c},"${p.name.replace(/"/g, '""')}"`).join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: `coupons-${codes.length}.csv` });
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="mt-4 border-t border-stone-100 pt-4">
      <p className="text-sm text-stone-600">
        ออกแล้ว <span className="font-semibold tabular-nums">{p.coupons.issued}</span> ใบ · ยังไม่ใช้{" "}
        <span className="font-semibold tabular-nums">{p.coupons.unused}</span> ใบ
      </p>
      <form onSubmit={issue} className="mt-3 flex flex-wrap items-center gap-2">
        <label className="text-sm text-stone-600" htmlFor={`count-${p.id}`}>ออกคูปองเพิ่ม</label>
        <div className="w-24">
          <Input id={`count-${p.id}`} type="number" inputMode="numeric" min={1} max={500} value={count}
            onChange={(e) => setCount(e.target.value)} className="text-right" />
        </div>
        <span className="text-sm text-stone-600">ใบ</span>
        <Button type="submit" variant="secondary" loading={busy} disabled={!ok}>ออกคูปอง</Button>
      </form>
      {error && <div className="mt-2"><ErrorNotice message={error} /></div>}
      <div className="mt-4 border-t border-stone-100 pt-4">
        <LineCouponSender promotionId={p.id} name={p.name} tiers={tiers} usable={["active", "scheduled"].includes(promotionState(p))} onIssued={() => router.refresh()} />
      </div>
      <Dialog open={issued !== null} onClose={() => setIssued(null)} title={`ออกคูปองแล้ว ${issued?.length ?? 0} ใบ`}
        description="โค้ดชุดนี้แสดงครั้งเดียว ดาวน์โหลดเก็บไว้ก่อนปิด"
        footer={<>
          <Button variant="ghost" onClick={() => setIssued(null)}>ปิด</Button>
          <Button onClick={() => issued && download(issued)}>ดาวน์โหลด CSV</Button>
        </>}>
        <ul className="grid max-h-80 grid-cols-2 gap-2 overflow-y-auto sm:grid-cols-3">
          {issued?.map((c) => <li key={c} className="rounded bg-stone-100 px-2 py-1 text-center font-mono text-sm tracking-wider">{c}</li>)}
        </ul>
      </Dialog>
    </div>
  );
}
