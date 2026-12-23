"use client";
import { useState } from "react";
import { Button, Dialog, ErrorNotice, Field, Input, Switch } from "@/components/ui";
import type { ChatBody, LineChat } from "../schema";

const NEW: ChatBody = { id: null, label: "", branchIds: null, onClose: true, dailyAt: null, answers: true, showSales: false, showCash: false };

/** Who gets reports, about which branches, and when. Remounted per use (key). */
export function ChatDialog({ chat, branches, busy, error, onSave, onClose }: {
  chat: LineChat | null;
  branches: Array<{ id: string; name: string }>;
  busy: boolean;
  error: string | null;
  onSave: (body: ChatBody) => void;
  onClose: () => void;
}) {
  const [form, setForm] = useState<ChatBody>(() => chat ? {
    id: chat.id, label: chat.label, branchIds: chat.branchIds, onClose: chat.onClose, dailyAt: chat.dailyAt, answers: chat.answers, showSales: chat.showSales, showCash: chat.showCash,
  } : NEW);
  const set = (change: Partial<ChatBody>) => setForm((f) => ({ ...f, ...change }));
  const picked = form.branchIds;
  const valid = form.label.trim() !== "" && picked?.length !== 0;
  return (
    <Dialog open title={chat ? "แก้ไขผู้รับ" : "เพิ่มผู้รับหรือกลุ่ม"} onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>ยกเลิก</Button>
          <Button form="line-chat" type="submit" loading={busy} disabled={!valid}>{chat ? "บันทึก" : "เพิ่มและรับรหัส"}</Button>
        </>
      }>
      <form id="line-chat" className="space-y-5" onSubmit={(e) => { e.preventDefault(); if (valid) onSave({ ...form, label: form.label.trim() }); }}>
        <Field label="ชื่อที่ใช้เรียก" hint="เช่น คุณแม่ หรือ กลุ่มผู้จัดการ">
          <Input autoFocus maxLength={60} value={form.label} onChange={(e) => set({ label: e.target.value })} />
        </Field>
        <fieldset className="flex flex-col items-start gap-2">
          <legend className="mb-1.5 text-sm font-medium text-stone-700">สาขาที่ให้เห็น</legend>
          <Switch label="ทุกสาขา รวมสาขาที่เปิดใหม่" checked={picked === null} onChange={(all) => set({ branchIds: all ? null : [] })} />
          {picked !== null && (
            <div className="max-h-52 w-full overflow-y-auto rounded-lg border border-stone-200 px-3 py-1">
              {branches.map((b) => (
                <label key={b.id} className="flex min-h-11 items-center gap-3 text-sm">
                  <input type="checkbox" className="size-5 accent-brand-700" checked={picked.includes(b.id)}
                    onChange={(e) => set({ branchIds: e.target.checked ? [...picked, b.id] : picked.filter((x) => x !== b.id) })} />
                  {b.name}
                </label>
              ))}
            </div>
          )}
        </fieldset>
        <fieldset className="flex flex-col items-start gap-3">
          <legend className="mb-1.5 text-sm font-medium text-stone-700">ส่งเมื่อไร</legend>
          <Switch label="ทุกครั้งที่สาขากดปิดยอด" checked={form.onClose} onChange={(onClose) => set({ onClose })} />
          <Switch label="สรุปรวมทุกวันตามเวลา" checked={form.dailyAt !== null} onChange={(on) => set({ dailyAt: on ? "22:30" : null })} />
          {form.dailyAt !== null && (
            <Field className="w-full" label="เวลา" hint="บอกสาขาที่ยังไม่ปิดยอดด้วย ถ้าตั้งก่อน 06:00 จะสรุปของวันก่อนหน้า">
              <Input type="time" required value={form.dailyAt} onChange={(e) => e.target.value && set({ dailyAt: e.target.value.slice(0, 5) })} />
            </Field>
          )}
        </fieldset>
        <fieldset className="flex flex-col items-start gap-3">
          <legend className="mb-1.5 text-sm font-medium text-stone-700">ในแชทนี้</legend>
          <Switch label="ให้บอทตอบคำถาม เช่น “ยอดวันนี้”" checked={form.answers} onChange={(answers) => set({ answers })} />
        </fieldset>
        <fieldset className="flex flex-col items-start gap-3">
          <legend className="mb-1.5 text-sm font-medium text-stone-700">ยอดขาย</legend>
          <Switch label="ให้แชทนี้เห็นยอดขาย" checked={form.showSales} onChange={(showSales) => set({ showSales, showCash: showSales && form.showCash })} />
          <p className="text-sm text-stone-600">
            {form.showSales ? "ทุกคนในแชทนี้จะเห็นยอดขายและเมนูขายดี รวมถึงคนที่เข้ากลุ่มทีหลัง" : "แชทนี้จะรู้แค่ว่าสาขาไหนปิดยอดแล้วหรือยัง ไม่เห็นตัวเลข"}
          </p>
          {form.showSales && <Switch label="แสดงเงินสดขาดหรือเกินด้วย" checked={form.showCash} onChange={(showCash) => set({ showCash })} />}
        </fieldset>
        {error && <ErrorNotice message={error} />}
      </form>
    </Dialog>
  );
}
