"use client";

import { useRouter } from "next/navigation";
import { useCallback, useState } from "react";
import { Badge, EmptyState, ErrorNotice, Panel, Select } from "@/components/ui";
import { useActionRunner } from "@/hooks/use-action-runner";
import { date, num, time } from "@/lib/format";
import { updateLeadStatus } from "../api-client";
import { LEAD_STATUS_TH, LEAD_STATUSES, type LeadStatus } from "../constants";
import type { Lead } from "../schema";

const TONE: Record<LeadStatus, "info" | "warn" | "success" | "neutral"> = { new: "warn", contacted: "info", won: "success", lost: "neutral" };

/** Landing-page leads for platform admins: who to call, and where each one stands. */
export function LeadList({ leads }: { leads: readonly Lead[] }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const refresh = useCallback(() => router.refresh(), [router]);
  const { busy, run } = useActionRunner(setError, refresh);

  if (leads.length === 0) {
    return (
      <EmptyState icon="users" title="ยังไม่มีร้านขอให้ติดต่อ">
        ร้านที่กรอกฟอร์มจากหน้าเว็บจะขึ้นที่นี่ และแจ้งเตือนที่กระดิ่ง
      </EmptyState>
    );
  }

  const open = leads.filter((l) => l.status === "new").length;
  return (
    <Panel title="ร้านที่ขอให้ติดต่อ" description={`${num(leads.length)} รายการ · รอติดต่อ ${num(open)}`}>
      {error && <div className="mb-4"><ErrorNotice message={error} /></div>}
      <ul className="-mx-5 divide-y divide-stone-100 border-t border-stone-100">
        {leads.map((l) => (
          <li key={l.id} className="grid gap-3 px-5 py-4 md:grid-cols-[1fr_auto] md:items-start">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium text-stone-900">{l.shopName}</span>
                <Badge tone={TONE[l.status]}>{LEAD_STATUS_TH[l.status]}</Badge>
                {l.planKey && <span className="text-sm capitalize text-stone-500">สนใจ {l.planKey}</span>}
              </div>
              <p className="mt-1 text-sm text-stone-600">
                {l.contactName} · <a href={`tel:${l.phone}`} className="font-medium text-brand-700 underline-offset-2 hover:underline">{l.phone}</a>
                {l.email && <> · <a href={`mailto:${l.email}`} className="text-brand-700 underline-offset-2 hover:underline">{l.email}</a></>}
                {" · "}{num(l.branchCount)} สาขา
              </p>
              {l.message && <p className="mt-2 whitespace-pre-line rounded-lg bg-stone-50 px-3 py-2 text-sm text-stone-700">{l.message}</p>}
              <p className="mt-1.5 text-xs text-stone-400">ส่งเมื่อ {date(l.createdAt)} {time(l.createdAt)}</p>
            </div>
            <Select
              aria-label={`สถานะของ ${l.shopName}`}
              className="h-10 md:w-40"
              value={l.status}
              disabled={busy}
              onChange={(e) => void run(() => updateLeadStatus(l.id, e.target.value as LeadStatus))}
              options={LEAD_STATUSES.map((s) => ({ value: s, label: LEAD_STATUS_TH[s] }))}
            />
          </li>
        ))}
      </ul>
    </Panel>
  );
}
