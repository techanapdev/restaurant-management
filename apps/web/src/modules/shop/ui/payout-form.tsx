"use client";
import { useState } from "react";
import { Button, ErrorNotice } from "@/components/ui";
import type { Payout, PayoutBody } from "../schema";

const field = "mt-1 h-11 w-full rounded-lg border border-stone-300 px-3 disabled:bg-stone-50 disabled:text-stone-500";

/** One branch's PromptPay and bank account. Calls `onSave`; knows nothing of the API. */
export function PayoutForm({ value, disabled, onSave }: {
  value: Payout;
  disabled: boolean;
  onSave: (body: PayoutBody) => Promise<void>;
}) {
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      await onSave({
        promptPayId: String(f.get("promptPayId") ?? ""),
        bankName: String(f.get("bankName") ?? ""),
        accountName: String(f.get("accountName") ?? ""),
        accountNumber: String(f.get("accountNumber") ?? ""),
      });
      setSaved(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "บันทึกไม่สำเร็จ");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2">
      <label className="text-sm text-stone-600">พร้อมเพย์ (เบอร์มือถือ / เลข 13 หลัก)
        <input name="promptPayId" defaultValue={value.promptPayId ?? ""} inputMode="numeric" disabled={disabled} className={field} />
      </label>
      <label className="text-sm text-stone-600">ธนาคาร
        <input name="bankName" defaultValue={value.bankName ?? ""} maxLength={80} disabled={disabled} className={field} />
      </label>
      <label className="text-sm text-stone-600">ชื่อบัญชี
        <input name="accountName" defaultValue={value.accountName ?? ""} maxLength={120} disabled={disabled} className={field} />
      </label>
      <label className="text-sm text-stone-600">เลขบัญชี
        <input name="accountNumber" defaultValue={value.accountNumber ?? ""} inputMode="numeric" disabled={disabled} className={field} />
      </label>
      {!disabled && (
        <div className="flex items-center gap-3 sm:col-span-2">
          <Button type="submit" size="sm" disabled={busy}>{busy ? "กำลังบันทึก…" : "บันทึกบัญชีรับเงิน"}</Button>
          {saved && <span role="status" className="text-sm text-emerald-700">บันทึกแล้ว เจ้าของร้านได้รับแจ้งเตือน</span>}
        </div>
      )}
      {error && <div className="sm:col-span-2"><ErrorNotice message={error} /></div>}
    </form>
  );
}
