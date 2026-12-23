"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Badge, Button, Dialog, ErrorNotice, Field, Panel, Select, Textarea } from "@/components/ui";
import { cn } from "@/lib/cn";
import { date } from "@/lib/format";
import { REQUEST_TOPICS, STATUS_TONE, statusLabel, TOPIC_LABEL, type RequestTopic } from "@/modules/requests/constants";
import * as contactApi from "../api-client";
import type { ShopContact } from "../schema";

const LINK = "inline-flex h-11 items-center justify-center rounded-lg px-4 text-[0.95rem] font-medium max-sm:w-full";
const FORM = "contact-request";

/** Reach whoever looks after the shop: LINE, phone, email, or a request to be contacted, with where it stands. */
export function ContactPanel({ tenantId, contact, title, children }: {
  tenantId: string;
  contact: ShopContact;
  title: string;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const last = contact.request;
  const waiting = last?.status === "new" || last?.status === "contacted";
  const channels = [
    contact.lineUrl && { href: contact.lineUrl, label: "คุยทาง LINE" },
    contact.phone && { href: `tel:${contact.phone}`, label: `โทร ${contact.phone}` },
    contact.email && { href: `mailto:${contact.email}`, label: "ส่งอีเมล" },
  ].filter((c) => !!c);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true);
    setError(null);
    try {
      await contactApi.requestContact(tenantId, { topic: f.get("topic") as RequestTopic, message: String(f.get("message") ?? "").trim() || undefined });
      setOpen(false);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "ส่งคำขอไม่สำเร็จ");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel title={title}>
      <div className="space-y-4">
        <p className="text-sm text-stone-600">{children}</p>
        <div className="flex flex-wrap gap-2">
          {channels.map((c, i) => (
            <a key={c.href} href={c.href} {...(c.href.startsWith("https:") && { target: "_blank", rel: "noreferrer" })}
              className={cn(LINK, i === 0 ? "bg-brand-700 text-white hover:bg-brand-800" : "border border-stone-300 bg-white text-stone-800 hover:bg-stone-50")}>
              {c.label}
            </a>
          ))}
          {!waiting && (
            <Button className="h-11 max-sm:w-full" variant={channels.length ? "secondary" : "primary"} onClick={() => setOpen(true)}>
              ขอให้ติดต่อกลับ
            </Button>
          )}
        </div>
        {last && (
          <p className="flex flex-wrap items-center gap-2 text-sm text-stone-600">
            <Badge tone={STATUS_TONE[last.status]}>{last.status === "new" ? "ส่งคำขอแล้ว" : statusLabel(last.status)}</Badge>
            {TOPIC_LABEL[last.topic]} · ส่งเมื่อ {date(last.createdAt)}
          </p>
        )}
      </div>
      <Dialog open={open} onClose={() => setOpen(false)} title="ขอให้ติดต่อกลับ" sheet
        description="ผู้ดูแลจะเห็นชื่อร้าน ชื่อและอีเมลของคุณ"
        footer={<><Button variant="secondary" onClick={() => setOpen(false)}>ยกเลิก</Button><Button type="submit" form={FORM} loading={busy}>ส่งคำขอ</Button></>}>
        <form id={FORM} onSubmit={submit} className="space-y-4">
          <Field label="เรื่อง"><Select name="topic" options={REQUEST_TOPICS.map((t) => ({ value: t, label: TOPIC_LABEL[t] }))} /></Field>
          <div>
            <label htmlFor="contact-message" className="mb-1.5 block text-sm font-medium text-stone-700">รายละเอียด (ไม่บังคับ)</label>
            <Textarea id="contact-message" name="message" rows={3} maxLength={1000} placeholder="เช่น อยากเปลี่ยนเป็น Chain เบอร์ที่สะดวกให้โทรกลับ" />
          </div>
          {error && <ErrorNotice message={error} />}
        </form>
      </Dialog>
    </Panel>
  );
}
