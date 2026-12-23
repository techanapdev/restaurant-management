"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button, ErrorNotice, Field, Input, Panel, useToast } from "@/components/ui";
import { ApiRequestError } from "@/lib/api/client";
import * as contactApi from "../api-client";
import type { ContactChannels } from "../schema";

/** The channels shops see on their plan page. `partnerId` null = our own team. */
export function ContactForm({ partnerId, title, channels }: { partnerId: string | null; title: string; channels?: ContactChannels }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();
  const toast = useToast();

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const text = (name: string) => String(f.get(name) ?? "").trim();
    setBusy(true);
    setError(null);
    try {
      await contactApi.saveChannels({ partnerId, line: text("line"), phone: text("phone"), email: text("email") });
      toast.success("บันทึกช่องทางติดต่อแล้ว");
      router.refresh();
    } catch (err) {
      const issue = err instanceof ApiRequestError ? err.body.issues?.[0]?.message : undefined; // says which field
      setError(issue ?? (err instanceof Error ? err.message : "บันทึกไม่สำเร็จ"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel title={title} description="ร้านที่ดูแลเห็นเป็นปุ่มให้กดติดต่อ ช่องที่เว้นว่างจะไม่แสดง">
      <form onSubmit={submit} className="grid gap-4 sm:grid-cols-3">
        <Field label="LINE" hint="@ไอดี หรือลิงก์จาก LINE">
          <Input name="line" maxLength={250} defaultValue={channels?.lineUrl ?? ""} autoComplete="off" />
        </Field>
        <Field label="เบอร์โทร"><Input name="phone" type="tel" maxLength={20} defaultValue={channels?.phone ?? ""} /></Field>
        <Field label="อีเมล"><Input name="email" type="email" maxLength={200} defaultValue={channels?.email ?? ""} /></Field>
        <div className="space-y-3 sm:col-span-3">
          {error && <ErrorNotice message={error} />}
          <Button type="submit" loading={busy}>บันทึก</Button>
        </div>
      </form>
    </Panel>
  );
}
