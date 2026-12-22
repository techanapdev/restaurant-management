"use client";
import { useState } from "react";
import { Button, Dialog, Field, Textarea } from "@/components/ui";
import type { StaffTransfer } from "../schema";

/** Turn a request down, with an optional reason the other branch will see. */
export function RejectDialog({ transfer, busy, onClose, onReject }: {
  transfer: StaffTransfer | null;
  busy: boolean;
  onClose: () => void;
  onReject: (note: string) => void;
}) {
  const [note, setNote] = useState("");
  return (
    <Dialog
      open={transfer !== null}
      onClose={() => { setNote(""); onClose(); }}
      size="sm"
      title="ไม่อนุมัติคำขอ"
      description={transfer ? `${transfer.userName} จาก${transfer.fromBranchName}` : undefined}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>ปิด</Button>
          <Button variant="danger" loading={busy} onClick={() => { onReject(note.trim()); setNote(""); }}>ไม่อนุมัติ</Button>
        </>
      }
    >
      <Field label="เหตุผล (ถ้ามี)">
        <Textarea rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder="เช่น คนพอแล้วช่วงนี้" />
      </Field>
    </Dialog>
  );
}
