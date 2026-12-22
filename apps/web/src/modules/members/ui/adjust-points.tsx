"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button, Dialog } from "@/components/ui";
import * as membersApi from "../api-client";

/** Add or remove points with a reason (member.manage); recorded in the points ledger. */
export function AdjustPoints({ customerId, name, points }: { customerId: string; name: string; points: number }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [delta, setDelta] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const n = Math.trunc(Number(delta) || 0);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await membersApi.adjustPoints(customerId, { delta: n, note });
      setOpen(false);
      setDelta("");
      setNote("");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "บันทึกไม่สำเร็จ");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Button size="sm" variant="ghost" onClick={() => setOpen(true)}>ปรับแต้ม</Button>
      {open && (
        <Dialog open title={`ปรับแต้ม ${name}`} onClose={() => setOpen(false)}>
          <form className="space-y-4" onSubmit={save}>
            <p className="text-sm text-stone-600">มีอยู่ {points.toLocaleString("th-TH")} แต้ม · ใส่ติดลบเพื่อหักแต้ม</p>
            <label className="block text-sm text-stone-600">จำนวนแต้ม
              <input inputMode="numeric" value={delta} onChange={(e) => setDelta(e.target.value.replace(/[^\d-]/g, ""))}
                placeholder="เช่น 50 หรือ -20" className="mt-1 block h-11 w-full rounded-lg border border-stone-300 px-3 text-right tabular-nums" />
            </label>
            <label className="block text-sm text-stone-600">เหตุผล
              <input required maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} placeholder="เช่น ย้ายแต้มจากบัตรเดิม"
                className="mt-1 block h-11 w-full rounded-lg border border-stone-300 px-3" />
            </label>
            {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
            <Button type="submit" disabled={busy || n === 0 || note.trim() === "" || points + n < 0}>
              {n >= 0 ? `เพิ่ม ${n} แต้ม` : `หัก ${-n} แต้ม`}
            </Button>
          </form>
        </Dialog>
      )}
    </>
  );
}
