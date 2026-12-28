"use client";
import { useState } from "react";
import { sessionClock } from "@rm/restaurant";
import { Button, Icon, LinkButton } from "@/components/ui";
import { thb, time } from "@/lib/format";
import type { FloorSession, UpdateGuestsBody } from "../schema";
import { GuestFields } from "./guest-fields";

export interface SessionPanelProps {
  session: FloorSession;
  /** The party's tables, in name order. */
  tables: Array<{ id: string; label: string }>;
  posHref: string;
  checkoutHref: string;
  now: Date;
  busy: boolean;
  onAddTable: () => void;
  onMerge: () => void;
  onRemoveTable: (tableId: string) => void;
  onMoveTable: (tableId: string) => void;
  onSplit: () => void;
  onShowQr: () => void;
  onSaveGuests: (body: UpdateGuestsBody) => void;
  onClose: () => void;
  onDismiss: () => void;
}

/** Details and actions for the selected party. */
export function SessionPanel({ session, tables, posHref, checkoutHref, now, busy, onAddTable, onMerge, onRemoveTable, onMoveTable, onSplit, onShowQr, onSaveGuests, onClose, onDismiss }: SessionPanelProps) {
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

      <p className="flex flex-wrap items-baseline gap-x-3 text-stone-600">
        <span className="text-2xl font-semibold tabular-nums text-stone-900">{thb(session.amount)}</span>
        <span>{session.guestsAdult + session.guestsChild} คน</span>
        <span>{session.itemCount} รายการ</span>
      </p>

      <div className="grid grid-cols-2 gap-2">
        <LinkButton href={posHref} variant="primary" size="lg" data-tour="floor-order">สั่งอาหาร</LinkButton>
        <LinkButton href={checkoutHref} size="lg" data-tour="floor-checkout">เช็กบิล</LinkButton>
      </div>

      <section aria-label="โต๊ะของกลุ่มนี้">
        <h3 className="mb-2 text-sm font-medium text-stone-500">โต๊ะ</h3>
        <ul className="flex flex-wrap gap-2">
          {tables.map((t) => (
            <li key={t.id} className="flex h-10 items-center rounded-lg bg-brand-50 pl-3 font-medium text-brand-900 pointer-coarse:h-11">
              {t.label}
              {tables.length > 1 ? (
                <button type="button" disabled={busy} onClick={() => onRemoveTable(t.id)} aria-label={`เอาโต๊ะ ${t.label} ออก`} title="เอาโต๊ะนี้ออก"
                  className="grid h-full w-9 place-items-center text-brand-700 hover:text-red-700 pointer-coarse:w-11"><Icon name="x" size={15} /></button>
              ) : <span className="w-3" />}
            </li>
          ))}
          <li>
            <Button variant="ghost" className="text-brand-800" disabled={busy} onClick={onAddTable}><Icon name="plus" size={16} />เพิ่มโต๊ะ</Button>
          </li>
        </ul>
      </section>

      {editing ? (
        <div className="space-y-3 border-y border-stone-200 py-4">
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
        <ul className="divide-y divide-stone-200 border-y border-stone-200">
          <Action icon="move" label="ย้ายไปโต๊ะอื่น" disabled={busy || tables.length !== 1} hint={tables.length > 1 ? "ลากโต๊ะที่จะย้ายบนผัง" : undefined} onClick={() => onMoveTable(tables[0]!.id)} />
          <Action icon="merge" label="รวมกับโต๊ะอื่น" disabled={busy} onClick={onMerge} />
          <Action icon="split" label="แยกโต๊ะ" disabled={busy || tables.length < 2 || session.guestsAdult + session.guestsChild < 2}
            hint={tables.length < 2 ? "ใช้ได้เมื่อมี 2 โต๊ะขึ้นไป" : undefined} onClick={onSplit} />
          <Action icon="users" label="แก้จำนวนลูกค้า" disabled={busy} onClick={() => setEditing(true)} />
          <Action icon="qr" label="QR สั่งอาหาร" disabled={busy} onClick={onShowQr} />
        </ul>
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
          <Button variant="ghost" className="w-full text-red-700!" onClick={() => setConfirmClose(true)}>ปิดโต๊ะ (ไม่มีรายการ)</Button>
        )}
      </div>
    </aside>
  );
}

function Action({ icon, label, hint, disabled, onClick }: {
  icon: React.ComponentProps<typeof Icon>["name"]; label: string; hint?: string; disabled: boolean; onClick: () => void;
}) {
  return (
    <li>
      <button type="button" disabled={disabled} onClick={onClick}
        className="flex min-h-11 w-full items-center gap-3 text-left hover:text-brand-800 focus-visible:outline-2 focus-visible:outline-brand-600 disabled:text-stone-400">
        <Icon name={icon} size={17} className="text-stone-500" />
        <span className="flex-1">{label}</span>
        {hint && <span className="text-xs text-stone-500">{hint}</span>}
      </button>
    </li>
  );
}
