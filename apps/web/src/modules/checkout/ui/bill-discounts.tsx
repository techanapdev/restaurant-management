"use client";
import { useState } from "react";
import { baht, formatThaiPhone, maxRedeemable, normalizeThaiPhone, pointsEarned } from "@rm/restaurant";
import { Button } from "@/components/ui";
import { thb } from "@/lib/format";
import type { Bill, BillMember, Checkout } from "../schema";

export interface BillDiscountsProps {
  bill: Bill;
  presets: Checkout["presets"];
  loyalty: Checkout["loyalty"];
  busy: boolean;
  onPreset: (presetId: string | null) => void;
  /** Find a member by phone; with a name, add them. */
  onFindMember: (phone: string, name?: string) => Promise<BillMember | null>;
  onMember: (customerId: string | null) => void;
  onRedeem: (points: number) => void;
}

const pill = (on: boolean) =>
  `h-10 rounded-full px-4 text-sm font-medium ring-1 pointer-coarse:h-11 ${
    on ? "bg-stone-900 text-white ring-stone-900" : "bg-white text-stone-700 ring-stone-300 hover:bg-stone-50"}`;

/**
 * Preset discount buttons and the member on the active bill. Only before any
 * payment: after that the database refuses changes, so this shows them read-only.
 */
export function BillDiscounts({ bill, presets, loyalty, busy, onPreset, onFindMember, onMember, onRedeem }: BillDiscountsProps) {
  const locked = bill.status !== "open" || bill.paid > 0 || bill.pending > 0;
  if (presets.length === 0 && !loyalty) return null;

  return (
    <section aria-label="ส่วนลดและสมาชิก" className="space-y-4 rounded-xl bg-stone-50 p-3 ring-1 ring-stone-200">
      {presets.length > 0 && (
        <div className="space-y-2">
          <p className="text-sm font-medium text-stone-700">ส่วนลด</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={pill(bill.presetId === null)} disabled={locked || busy}
              aria-pressed={bill.presetId === null} onClick={() => bill.presetId && onPreset(null)}>ไม่ลด</button>
            {presets.map((p) => (
              <button key={p.id} type="button" className={pill(bill.presetId === p.id)} disabled={locked || busy}
                aria-pressed={bill.presetId === p.id} onClick={() => bill.presetId !== p.id && onPreset(p.id)}>
                {p.name}
              </button>
            ))}
          </div>
        </div>
      )}
      {loyalty && (
        <MemberBox bill={bill} loyalty={loyalty} locked={locked} busy={busy}
          onFindMember={onFindMember} onMember={onMember} onRedeem={onRedeem} />
      )}
    </section>
  );
}

function MemberBox({ bill, loyalty, locked, busy, onFindMember, onMember, onRedeem }: {
  bill: Bill;
  loyalty: NonNullable<Checkout["loyalty"]>;
  locked: boolean;
  busy: boolean;
} & Pick<BillDiscountsProps, "onFindMember" | "onMember" | "onRedeem">) {
  const program = { bahtPerPoint: baht(loyalty.bahtPerPoint), pointValue: baht(loyalty.pointValue), minRedeem: loyalty.minRedeem };
  const member = bill.member;
  const earns = pointsEarned(baht(bill.total), program);

  if (!member) {
    return locked ? null : <FindMember busy={busy} onFind={onFindMember} onPick={(m) => onMember(m.id)} />;
  }

  const room = baht(bill.subtotal - (bill.discount - bill.pointsDiscount));
  const most = maxRedeemable(member.points, room, program);
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="font-medium">{member.name ?? "สมาชิก"} <span className="text-sm text-stone-500">{member.phone && formatThaiPhone(member.phone)}</span></p>
          <p className="text-sm text-stone-600">
            มี <span className="font-semibold tabular-nums">{member.points.toLocaleString("th-TH")}</span> แต้ม
            {bill.status === "paid"
              ? bill.pointsEarned > 0 && ` · ได้รับ ${bill.pointsEarned} แต้มจากบิลนี้`
              : earns > 0 && ` · บิลนี้จะได้ ${earns} แต้ม`}
          </p>
        </div>
        {!locked && <Button size="sm" variant="ghost" disabled={busy} onClick={() => onMember(null)}>เปลี่ยนสมาชิก</Button>}
      </div>
      {!locked && (bill.pointsRedeemed > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white p-2 ring-1 ring-stone-200">
          <span className="text-sm">ใช้ {bill.pointsRedeemed} แต้ม ลด {thb(bill.pointsDiscount)} <span className="text-stone-500">(ตัดแต้มเมื่อชำระ)</span></span>
          <Button size="sm" variant="ghost" disabled={busy} onClick={() => onRedeem(0)}>ไม่ใช้แต้ม</Button>
        </div>
      ) : most > 0 ? (
        <RedeemForm most={most} min={loyalty.minRedeem} pointValue={loyalty.pointValue} busy={busy} onRedeem={onRedeem} />
      ) : (
        member.points > 0 && <p className="text-xs text-stone-500">ใช้แต้มได้ตั้งแต่ {loyalty.minRedeem} แต้มขึ้นไป</p>
      ))}
    </div>
  );
}

function RedeemForm({ most, min, pointValue, busy, onRedeem }: {
  most: number; min: number; pointValue: number; busy: boolean; onRedeem: (points: number) => void;
}) {
  const [text, setText] = useState(String(most));
  const n = Math.trunc(Number(text) || 0);
  const ok = n >= min && n <= most;
  return (
    <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); if (ok) onRedeem(n); }}>
      <label className="text-sm text-stone-600">ใช้แต้ม (สูงสุด {most})
        <input inputMode="numeric" value={text} onChange={(e) => setText(e.target.value.replace(/\D/g, ""))}
          className="mt-1 block h-11 w-28 rounded-lg border border-stone-300 bg-white px-3 text-right tabular-nums" />
      </label>
      <Button type="submit" disabled={busy || !ok}>ลด {thb(ok ? n * pointValue : 0)}</Button>
      {n !== most && <Button variant="ghost" onClick={() => setText(String(most))}>ใช้สูงสุด</Button>}
    </form>
  );
}

/** Phone first; if nobody has it, the same form asks for a name and adds the member. */
function FindMember({ busy, onFind, onPick }: {
  busy: boolean;
  onFind: (phone: string, name?: string) => Promise<BillMember | null>;
  onPick: (m: BillMember) => void;
}) {
  const [phone, setPhone] = useState("");
  const [name, setName] = useState("");
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const normalized = normalizeThaiPhone(phone);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!normalized) return setError("เบอร์โทรไม่ถูกต้อง");
    setError(null);
    try {
      const m = await onFind(normalized, notFound ? name.trim() : undefined);
      if (m) onPick(m);
      else setNotFound(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "ค้นหาไม่สำเร็จ");
    }
  }

  return (
    <form className="space-y-2" onSubmit={submit}>
      <p className="text-sm font-medium text-stone-700">สมาชิกสะสมแต้ม</p>
      <div className="flex flex-wrap items-end gap-2">
        <label className="min-w-0 flex-1 text-sm text-stone-600">เบอร์โทร
          <input type="tel" inputMode="tel" autoComplete="off" value={phone} placeholder="08x-xxx-xxxx"
            onChange={(e) => { setPhone(e.target.value); setNotFound(false); }}
            className="mt-1 block h-11 w-full rounded-lg border border-stone-300 bg-white px-3 tabular-nums" />
        </label>
        {!notFound && <Button type="submit" disabled={busy || !normalized}>ค้นหา</Button>}
      </div>
      {notFound && (
        <div className="flex flex-wrap items-end gap-2">
          <label className="min-w-0 flex-1 text-sm text-stone-600">ไม่พบเบอร์นี้ · สมัครสมาชิกใหม่ ชื่อ
            <input required maxLength={100} value={name} onChange={(e) => setName(e.target.value)} autoFocus
              className="mt-1 block h-11 w-full rounded-lg border border-stone-300 bg-white px-3" />
          </label>
          <Button type="submit" disabled={busy || name.trim() === ""}>สมัครและใช้กับบิลนี้</Button>
        </div>
      )}
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    </form>
  );
}
