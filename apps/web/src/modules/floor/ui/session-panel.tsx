"use client";
import Link from "next/link";
import { useState } from "react";
import { sessionClock } from "@rm/restaurant";
import { Button, Icon } from "@/components/ui";
import { thb, time } from "@/lib/format";
import type { FloorSession, UpdateGuestsBody } from "../schema";
import { GuestFields } from "./guest-fields";

export interface SessionPanelProps {
  session: FloorSession;
  posHref: string;
  checkoutHref: string;
  now: Date;
  busy: boolean;
  onAddTable: () => void;
  onMerge: () => void;
  onShowQr: () => void;
  onSaveGuests: (body: UpdateGuestsBody) => void;
  onClose: () => void;
  onDismiss: () => void;
}

/** Details and actions for the selected party. */
export function SessionPanel({ session, posHref, checkoutHref, now, busy, onAddTable, onMerge, onShowQr, onSaveGuests, onClose, onDismiss }: SessionPanelProps) {
  const [editing, setEditing] = useState(false);
  const [guests, setGuests] = useState({ guestsAdult: session.guestsAdult, guestsChild: session.guestsChild });
  const [confirmClose, setConfirmClose] = useState(false);
  const clock = sessionClock(session.openedAt, session.dueAt, now);

  return (
    <aside aria-label={`โต๊ะ ${session.label}`} className="flex h-full max-h-[50dvh] flex-col gap-4 overflow-y-auto border-t border-stone-200 bg-white p-4 lg:max-h-none lg:border-l lg:border-t-0">
      <header className="flex items-start justify-between gap-2">
        <div>
          <h2 className="text-2xl font-semibold">โต๊ะ {session.label}</h2>
          <p className="text-sm text-stone-500">
            เปิด {time(session.openedAt)} · นั่ง {clock.seatedMinutes} นาที
            {session.buffetName ? ` · ${session.buffetName}` : ""}
          </p>
        </div>
        <button type="button" onClick={onDismiss} aria-label="ปิดแผง" className="grid size-9 place-items-center rounded-lg text-stone-400 hover:bg-stone-100 hover:text-stone-700 pointer-coarse:size-11"><Icon name="x" size={18} /></button>
      </header>

      <dl className="grid grid-cols-3 gap-2 text-center">
        <Fact label="ลูกค้า" value={`${session.guestsAdult + session.guestsChild}`} />
        <Fact label="รายการ" value={`${session.itemCount}`} />
        <Fact label="ยอด" value={thb(session.amount)} />
      </dl>

      <div className="grid grid-cols-2 gap-2">
        <Link href={posHref} className="inline-flex h-12 items-center justify-center rounded-lg bg-brand-700 text-lg font-medium text-white hover:bg-brand-800">
          สั่งอาหาร
        </Link>
        <Link href={checkoutHref} className="inline-flex h-12 items-center justify-center rounded-lg bg-stone-900 text-lg font-medium text-white hover:bg-stone-800">
          เช็กบิล
        </Link>
      </div>

      {editing ? (
        <div className="space-y-3 rounded-lg p-3 ring-1 ring-stone-200">
          <GuestFields value={guests} onChange={setGuests} />
          <div className="flex gap-2">
            <Button variant="secondary" onClick={() => setEditing(false)}>ยกเลิก</Button>
            <Button
              disabled={busy || guests.guestsAdult + guests.guestsChild === 0}
              onClick={() => {
                onSaveGuests(guests);
                setEditing(false);
              }}
            >
              บันทึก
            </Button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          <Button variant="secondary" disabled={busy} onClick={() => setEditing(true)}>แก้จำนวนลูกค้า</Button>
          <Button variant="secondary" disabled={busy} onClick={onShowQr}>QR สั่งอาหาร</Button>
          <Button variant="secondary" disabled={busy} onClick={onAddTable}>เพิ่มโต๊ะ</Button>
          <Button variant="secondary" disabled={busy} onClick={onMerge}>รวมโต๊ะอื่นเข้ามา</Button>
        </div>
      )}

      <div className="mt-auto">
        {confirmClose ? (
          <div className="space-y-2 rounded-lg bg-red-50 p-3 text-sm">
            <p>ปิดโต๊ะ {session.label} โดยไม่เก็บเงิน? ใช้เมื่อลูกค้าไม่ได้สั่งอะไร (ถ้ามีรายการ ระบบจะให้เช็กบิลก่อน)</p>
            <div className="flex gap-2">
              <Button variant="secondary" onClick={() => setConfirmClose(false)}>ยกเลิก</Button>
              <Button variant="danger" disabled={busy} onClick={onClose}>ยืนยันปิดโต๊ะ</Button>
            </div>
          </div>
        ) : (
          <Button variant="ghost" className="w-full text-red-700" onClick={() => setConfirmClose(true)}>ปิดโต๊ะ (ไม่มีรายการ)</Button>
        )}
      </div>
    </aside>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg bg-stone-50 p-2">
      <dt className="text-xs text-stone-500">{label}</dt>
      <dd className="text-lg font-semibold tabular-nums">{value}</dd>
    </div>
  );
}
