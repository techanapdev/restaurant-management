"use client";
import { useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import { Badge, Button, ErrorNotice, Field, Panel, Select, useToast } from "@/components/ui";
import { useActionRunner } from "@/hooks/use-action-runner";
import { date, num, time } from "@/lib/format";
import * as requestsApi from "../api-client";
import { REQUEST_STATUSES, STATUS_TONE, statusLabel, TOPIC_LABEL, type RequestStatus } from "../constants";
import type { RequestDetail } from "../schema";

/** Everything they told us, who is on it, and where it stands. */
export function RequestPanel({ request: r }: { request: RequestDetail }) {
  const router = useRouter();
  const toast = useToast();
  const [error, setError] = useState<string | null>(null);
  const refresh = useCallback(() => router.refresh(), [router]);
  const { busy, run } = useActionRunner(setError, refresh);
  // A new landing-page request: accepting it also prepares the shop.
  const drafts = !r.fromShop && r.status === "new";
  const take = () => run(async () => {
    await requestsApi.takeRequest(r.id);
    if (drafts) toast.success("รับเรื่องแล้ว ร่างร้านส่งให้ทีมเซตอัปแล้ว");
  });
  const link = "font-medium text-brand-800 underline underline-offset-2";
  const facts: Array<[string, React.ReactNode]> = [
    ["ผู้ติดต่อ", r.contactName],
    ["เบอร์โทร", r.phone && <a href={`tel:${r.phone}`} className={link}>{r.phone}</a>],
    ["อีเมล", r.email && <a href={`mailto:${r.email}`} className={link}>{r.email}</a>],
    ["เรื่อง", r.topic && TOPIC_LABEL[r.topic]],
    ["จำนวนสาขา", r.branchCount && num(r.branchCount)],
    [r.fromShop ? "แพ็กเกจตอนนี้" : "แพ็กเกจที่สนใจ", r.planKey && <span className="capitalize">{r.planKey}</span>],
    ["พาร์ตเนอร์", r.partnerName],
    ["ส่งเมื่อ", `${date(r.createdAt)} ${time(r.createdAt)}`],
  ];
  return (
    <Panel title="รายละเอียดคำขอ" action={<Badge tone={STATUS_TONE[r.status]}>{statusLabel(r.status, r.fromShop)}</Badge>}>
      {error && <div className="mb-4"><ErrorNotice message={error} /></div>}
      <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2 lg:grid-cols-4">
        {facts.filter(([, v]) => v).map(([k, v]) => (
          <div key={k} className="min-w-0">
            <dt className="text-sm text-stone-500">{k}</dt>
            <dd className="mt-0.5 break-words text-stone-900">{v}</dd>
          </div>
        ))}
      </dl>
      {r.message && <p className="mt-4 whitespace-pre-line border-l-2 border-stone-200 pl-3 text-stone-700">{r.message}</p>}
      <div className="mt-5 flex flex-wrap items-end gap-4 border-t border-stone-100 pt-4">
        <Field label="สถานะ" className="w-full sm:w-56">
          <Select value={r.status} disabled={busy} options={REQUEST_STATUSES.map((s) => ({ value: s, label: statusLabel(s, r.fromShop) }))}
            onChange={(e: React.ChangeEvent<HTMLSelectElement>) => void run(() => requestsApi.setRequestStatus(r.id, e.target.value as RequestStatus))} />
        </Field>
        <p className="flex min-h-11 items-center text-sm text-stone-600">ผู้รับเรื่อง: {r.assignee ? `${r.assignee}${r.mine ? " (คุณ)" : ""}` : "ยังไม่มี"}</p>
        {!r.mine && <Button variant="secondary" className="h-11" loading={busy} onClick={() => void take()}>{drafts ? "รับเรื่องและเตรียมร้าน" : "รับเรื่องนี้"}</Button>}
      </div>
    </Panel>
  );
}
