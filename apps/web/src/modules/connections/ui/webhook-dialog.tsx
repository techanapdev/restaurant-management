"use client";
import { useState } from "react";
import { Button, Dialog, ErrorNotice, Field, Input } from "@/components/ui";
import { EVENTS, EVENT_LABELS, type WebhookEvent } from "../constants";
import type { NewWebhookBody } from "../schema";
import { BranchField } from "./branch-field";
import { useCreate } from "./use-create";

export function WebhookDialog({ branches, onCreate, onClose }: { branches: Array<{ id: string; name: string }>; onCreate: (body: NewWebhookBody) => Promise<void>; onClose: () => void }) {
  const [url, setUrl] = useState("");
  const [events, setEvents] = useState<WebhookEvent[]>([...EVENTS]);
  const [branchId, setBranchId] = useState<string | null>(null);
  const { busy, error, submit } = useCreate();
  return (
    <Dialog open title="เพิ่มปลายทาง" description="ผู้ดูแลระบบปลายทางเป็นคนให้ที่อยู่นี้" onClose={onClose}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void submit(() => onCreate({ url, events, branchId })); }}>
        {error && <ErrorNotice message={error} />}
        <Field label="ที่อยู่ปลายทาง" hint="ต้องเป็น https:// และเข้าถึงได้จากอินเทอร์เน็ต">
          <Input required type="url" inputMode="url" maxLength={500} value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://" />
        </Field>
        <fieldset>
          <legend className="mb-1 text-sm font-medium text-stone-700">แจ้งเมื่อ</legend>
          {EVENTS.map((event) => (
            <label key={event} className="flex min-h-11 cursor-pointer items-center gap-3 text-[0.95rem]">
              <input type="checkbox" className="size-5 accent-brand-700" checked={events.includes(event)}
                onChange={(e) => setEvents(e.target.checked ? [...events, event] : events.filter((x) => x !== event))} />
              {EVENT_LABELS[event]}
            </label>
          ))}
        </fieldset>
        <BranchField branches={branches} value={branchId} onChange={setBranchId} />
        <Button type="submit" className="w-full" disabled={busy || !url.trim() || events.length === 0}>{busy ? "กำลังเพิ่ม…" : "เพิ่มปลายทาง"}</Button>
      </form>
    </Dialog>
  );
}
