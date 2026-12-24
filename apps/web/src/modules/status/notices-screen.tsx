"use client";
import { useState } from "react";
import { Button, Dialog, EmptyState, ErrorNotice, Field, Input, Panel, Select, Switch, Textarea } from "@/components/ui";
import { useSave } from "@/hooks/use-save";
import * as statusApi from "./api-client";
import { SEVERITY } from "./constants";
import type { SystemNotice } from "./schema";
import { NoticeList } from "./ui/notice-list";

const NEW = { title: "", detail: "", severity: "degraded" as SystemNotice["severity"], resolved: false };

const LEVELS = (Object.keys(SEVERITY) as SystemNotice["severity"][]).map((value) => ({ value, label: SEVERITY[value].label }));

/** Platform admins: tell every shop what is wrong or planned, and when it is over. */
export function NoticesScreen({ notices }: { notices: SystemNotice[] }) {
  const { save, busy, error, clear } = useSave();
  const [editing, setEditing] = useState<{ id: string | null; form: typeof NEW } | null>(null);
  const set = (patch: Partial<typeof NEW>) => setEditing((e) => e && { ...e, form: { ...e.form, ...patch } });
  const close = () => { setEditing(null); clear(); };

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!editing) return;
    const { id, form } = editing;
    if (await save(form.resolved ? "ปิดประกาศแล้ว" : "ประกาศแล้ว ทุกร้านเห็นที่หน้าสถานะ", () => (id ? statusApi.updateNotice(id, form) : statusApi.addNotice(form)))) close();
  }

  return (
    <Panel title="ประกาศ" description="ที่เปิดอยู่ และที่ปิดไปใน 30 วัน"
      action={<Button onClick={() => setEditing({ id: null, form: NEW })}>เพิ่มประกาศ</Button>}>
      {notices.length === 0 ? <EmptyState icon="check-circle" title="ไม่มีประกาศ">ระบบมีปัญหาหรือจะปิดปรับปรุง ประกาศที่นี่ให้ทุกร้านรู้</EmptyState> : (
        <NoticeList notices={notices} action={(n) => (
          <Button size="sm" variant="secondary" onClick={() => setEditing({ id: n.id, form: { title: n.title, detail: n.detail, severity: n.severity, resolved: !!n.resolvedAt } })}>แก้ไข</Button>
        )} />
      )}
      {editing && (
        <Dialog open title={editing.id ? "แก้ไขประกาศ" : "เพิ่มประกาศ"} description="ใครก็เปิดอ่านได้ ไม่ต้องใส่ชื่อร้านหรือข้อมูลลูกค้า" onClose={close}>
          <form className="space-y-4" onSubmit={(e) => void submit(e)}>
            <Field label="หัวข้อ"><Input required minLength={3} maxLength={120} value={editing.form.title} onChange={(e) => set({ title: e.target.value })} /></Field>
            <Field label="ผลกับร้าน"><Select options={LEVELS} value={editing.form.severity}
              onChange={(e) => set({ severity: e.target.value as SystemNotice["severity"] })} /></Field>
            <Field label="รายละเอียด (ไม่บังคับ)" hint="ร้านต้องทำอะไร และคาดว่าเสร็จเมื่อไร">
              <Textarea rows={4} maxLength={1000} value={editing.form.detail} onChange={(e) => set({ detail: e.target.value })} />
            </Field>
            {editing.id && <Switch className="min-h-11" label="แก้ไขแล้ว" checked={editing.form.resolved} onChange={(resolved) => set({ resolved })} />}
            {error && <ErrorNotice message={error} />}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={close}>ยกเลิก</Button>
              <Button type="submit" loading={busy}>บันทึก</Button>
            </div>
          </form>
        </Dialog>
      )}
    </Panel>
  );
}
