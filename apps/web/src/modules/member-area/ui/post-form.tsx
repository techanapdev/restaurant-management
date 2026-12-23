"use client";
import { useState } from "react";
import { POST_LABEL, type PostKind } from "@rm/platform/line";
import { Button, ErrorNotice, Field, Input, Select, Switch, Textarea } from "@/components/ui";
import type { MemberPost, PostBody } from "../schema";

const KINDS = Object.keys(POST_LABEL) as PostKind[];
/** The last day of an instant, in Bangkok. */
const dayOf = (iso: string) => new Date(Date.parse(iso) + 7 * 3_600_000).toISOString().slice(0, 10);

export function PostForm({ initial, menuItems, busy, error, onSubmit, onCancel }: {
  initial?: MemberPost;
  menuItems: ReadonlyArray<{ id: string; name: string }>;
  busy: boolean;
  error: string | null;
  onSubmit: (body: PostBody) => void;
  onCancel: () => void;
}) {
  const [f, setF] = useState({
    kind: initial?.kind ?? ("menu" as PostKind), title: initial?.title ?? "", body: initial?.body ?? "",
    menuItemId: initial?.menuItemId ?? "", lastDay: initial?.endsAt ? dayOf(initial.endsAt) : "", active: initial?.active ?? true,
  });
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }));

  function pickItem(id: string) {
    const name = menuItems.find((m) => m.id === id)?.name;
    setF((x) => ({ ...x, menuItemId: id, title: x.title.trim() === "" && name ? name.slice(0, 80) : x.title }));
  }

  return (
    <form className="space-y-4" onSubmit={(e) => {
      e.preventDefault();
      onSubmit({ kind: f.kind, title: f.title.trim(), body: f.body.trim() || null, menuItemId: f.menuItemId || null,
        endsAt: f.lastDay ? `${f.lastDay}T23:59:59+07:00` : null, active: f.active });
    }}>
      <Field label="ประเภท">
        <Select value={f.kind} onChange={(e) => set("kind", e.target.value as PostKind)} options={KINDS.map((k) => ({ value: k, label: POST_LABEL[k] }))} />
      </Field>
      {f.kind === "menu" && (
        <Field label="เมนู (ไม่บังคับ)" hint="หน้าสมาชิกจะแสดงรูปและราคาของเมนูนี้">
          <Select value={f.menuItemId} onChange={(e) => pickItem(e.target.value)}
            options={[{ value: "", label: "ไม่ระบุ" }, ...menuItems.map((m) => ({ value: m.id, label: m.name }))]} />
        </Field>
      )}
      <Field label="หัวข้อ"><Input value={f.title} onChange={(e) => set("title", e.target.value)} maxLength={80} required /></Field>
      <Field label="รายละเอียด (ไม่บังคับ)"><Textarea rows={3} value={f.body} onChange={(e) => set("body", e.target.value)} maxLength={500} /></Field>
      <Field label="แสดงถึงวันที่ (ไม่บังคับ)"><Input type="date" value={f.lastDay} onChange={(e) => set("lastDay", e.target.value)} /></Field>
      <Switch label="แสดงในหน้าสมาชิก" checked={f.active} onChange={(v) => set("active", v)} />
      {error && <ErrorNotice message={error} />}
      <div className="flex justify-end gap-2">
        <Button variant="ghost" disabled={busy} onClick={onCancel}>ยกเลิก</Button>
        <Button type="submit" loading={busy} disabled={!f.title.trim()}>{initial ? "บันทึก" : "ลงประกาศ"}</Button>
      </div>
    </form>
  );
}
