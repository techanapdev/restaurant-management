"use client";
import { useState } from "react";
import { PIN_PROBLEM_TH, pinProblem } from "@rm/platform/staff";
import { Button, ErrorNotice } from "@/components/ui";
import type { AddPinStaffBody } from "../schema";
import { PIN_ROLES, type PinRoleKey } from "../pin-roles";

const field = "h-11 rounded-lg border border-stone-300 px-3";

/** Name, role and a first PIN; the manager tells the staff member their PIN in person. */
export function AddPinStaffForm({ onAdd }: { onAdd: (body: AddPinStaffBody) => Promise<void> }) {
  const [name, setName] = useState("");
  const [roleKey, setRoleKey] = useState<PinRoleKey>("cashier");
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const problem = pinProblem(pin);
    if (problem) return setError(PIN_PROBLEM_TH[problem]);
    setBusy(true);
    setError(null);
    try {
      await onAdd({ name, roleKey, pin });
      setName("");
      setPin("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "เพิ่มไม่สำเร็จ");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-[1fr_auto_auto]">
        <label className="text-sm text-stone-600">ชื่อเล่น
          <input required maxLength={60} value={name} onChange={(e) => setName(e.target.value)} className={`mt-1 block w-full ${field}`} />
        </label>
        <label className="text-sm text-stone-600">ตำแหน่ง
          <select value={roleKey} onChange={(e) => setRoleKey(e.target.value as PinRoleKey)} className={`mt-1 block w-full bg-white ${field}`}>
            {PIN_ROLES.map((r) => <option key={r.key} value={r.key}>{r.name}</option>)}
          </select>
        </label>
        <label className="text-sm text-stone-600">PIN 4-6 หลัก
          <input required inputMode="numeric" autoComplete="off" pattern="\d{4,6}" maxLength={6} value={pin}
            onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))} className={`mt-1 block w-full tracking-widest sm:w-32 ${field}`} />
        </label>
      </div>
      {error && <ErrorNotice message={error} />}
      <Button type="submit" disabled={busy}>{busy ? "กำลังเพิ่ม…" : "เพิ่มพนักงาน"}</Button>
    </form>
  );
}
