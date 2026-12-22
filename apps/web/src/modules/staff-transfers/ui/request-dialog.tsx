"use client";
import { useState } from "react";
import { addDays, loanDatesProblem } from "@rm/platform/staff-transfers";
import { Button, Dialog, Field, Input, PillTabs, Select, Textarea } from "@/components/ui";
import type { RequestTransferBody, TransferKind, TransferOptions } from "../schema";

const KINDS = [
  { value: "loan" as const, label: "ยืมตัวชั่วคราว" },
  { value: "permanent" as const, label: "ย้ายสาขาถาวร" },
];

/**
 * Ask to move or lend a staff member from a branch I manage. The receiving
 * branch's manager approves. Dates are checked here for quick feedback; the
 * server checks them again.
 */
export function RequestDialog({ open, options, today, busy, onClose, onSubmit }: {
  open: boolean;
  options: TransferOptions;
  today: string;
  busy: boolean;
  onClose: () => void;
  /** Resolves true when the request was sent. */
  onSubmit: (body: RequestTransferBody) => Promise<boolean>;
}) {
  const [kind, setKind] = useState<TransferKind>("loan");
  const [fromId, setFromId] = useState(options.fromBranches[0]?.id ?? "");
  const [userId, setUserId] = useState("");
  const [toId, setToId] = useState("");
  const [startsOn, setStartsOn] = useState(today);
  const [endsOn, setEndsOn] = useState(today);
  const [note, setNote] = useState("");
  const [tried, setTried] = useState(false);

  const from = options.fromBranches.find((b) => b.id === fromId) ?? options.fromBranches[0];
  const staff = from?.staff ?? [];
  const person = staff.find((s) => s.userId === userId);
  const targets = options.branches.filter((b) => b.id !== from?.id);

  const personError = !person ? "เลือกพนักงาน" : person.pending ? "คนนี้มีคำขอรออนุมัติอยู่แล้ว"
    : kind === "loan" && person.pinOnly ? "พนักงานที่เข้าด้วย PIN ยืมตัวไม่ได้ ใช้การย้ายสาขาแทน" : null;
  const toError = targets.some((b) => b.id === toId) ? null : "เลือกสาขาที่จะไป";
  const datesError = kind === "loan" ? loanDatesProblem(startsOn, endsOn, today) : null;
  const valid = !personError && !toError && !datesError;

  const reset = () => {
    setUserId(""); setToId(""); setNote(""); setStartsOn(today); setEndsOn(today); setTried(false);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setTried(true);
    if (!valid || !from) return;
    const base = { userId, fromBranchId: from.id, toBranchId: toId, note: note.trim() || undefined };
    const ok = await onSubmit(kind === "loan" ? { kind, ...base, startsOn, endsOn } : { kind, ...base });
    if (ok) reset();
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="ขอย้ายหรือยืมตัวพนักงาน"
      description="ผู้จัดการสาขาที่รับพนักงานเป็นคนอนุมัติ"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>ปิด</Button>
          <Button type="submit" form="transfer-request" loading={busy}>ส่งคำขอ</Button>
        </>
      }
    >
      <form id="transfer-request" onSubmit={submit} className="space-y-4" noValidate>
        <PillTabs label="ประเภท" options={KINDS} value={kind} onChange={setKind} />

        {options.fromBranches.length > 1 && (
          <Field label="จากสาขา">
            <Select value={from?.id ?? ""} onChange={(e) => { setFromId(e.target.value); setUserId(""); }}
              options={options.fromBranches.map((b) => ({ value: b.id, label: b.name }))} />
          </Field>
        )}

        <Field label={options.fromBranches.length > 1 ? "พนักงาน" : `พนักงานสาขา${from?.name ?? ""}`}
          error={tried ? personError : null}
          hint={staff.length === 0 ? "สาขานี้ยังไม่มีพนักงานที่คุณย้ายได้" : undefined}>
          <Select value={userId} onChange={(e) => setUserId(e.target.value)}>
            <option value="">เลือกพนักงาน</option>
            {staff.map((s) => (
              <option key={s.userId} value={s.userId} disabled={s.pending}>
                {s.name} · {s.roleName}{s.pending ? " (รออนุมัติ)" : ""}
              </option>
            ))}
          </Select>
        </Field>

        <Field label="ไปสาขา" error={tried ? toError : null}>
          <Select value={toId} onChange={(e) => setToId(e.target.value)}>
            <option value="">เลือกสาขา</option>
            {targets.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </Select>
        </Field>

        {kind === "loan" && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="วันเริ่ม">
              <Input type="date" value={startsOn} min={today} max={addDays(today, 90)}
                onChange={(e) => { setStartsOn(e.target.value); if (endsOn < e.target.value) setEndsOn(e.target.value); }} />
            </Field>
            <Field label="วันสุดท้าย" error={tried ? datesError : null} hint="ใช้สิทธิ์ที่สาขาปลายทางได้ถึงสิ้นวันนี้">
              <Input type="date" value={endsOn} min={startsOn} max={addDays(startsOn, 59)}
                onChange={(e) => setEndsOn(e.target.value)} />
            </Field>
          </div>
        )}
        {kind === "permanent" && (
          <p className="rounded-lg bg-stone-50 px-3 py-2.5 text-sm text-stone-600">
            เมื่ออนุมัติ พนักงานจะย้ายไปสาขาใหม่ทันที และไม่ได้อยู่สาขาเดิมอีก
          </p>
        )}

        <Field label="หมายเหตุ (ถ้ามี)">
          <Textarea rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder="เช่น ช่วยงานช่วงเทศกาล" />
        </Field>
      </form>
    </Dialog>
  );
}
