"use client";
import { useState } from "react";
import { Button, Select } from "@/components/ui";
import { date } from "@/lib/format";
import { SUPPORT_DAY_OPTIONS } from "../constants";
import type { DecideSupportBody, SupportOptions } from "../schema";

type Request = SupportOptions["requests"][number];

/** People on the setup team waiting for the owner's answer. */
export function SupportRequestList({ requests, busy, onDecide }: {
  requests: Request[];
  busy: boolean;
  onDecide: (requestId: string, body: DecideSupportBody) => void;
}) {
  return (
    <ul className="divide-y divide-stone-200 border-t border-stone-200">
      {requests.map((r) => <Row key={r.id} r={r} busy={busy} onDecide={onDecide} />)}
    </ul>
  );
}

function Row({ r, busy, onDecide }: { r: Request; busy: boolean; onDecide: (id: string, body: DecideSupportBody) => void }) {
  const [days, setDays] = useState(String(r.days));
  const options = SUPPORT_DAY_OPTIONS.some((o) => o.value === String(r.days))
    ? SUPPORT_DAY_OPTIONS : [{ value: String(r.days), label: `${r.days} วัน` }, ...SUPPORT_DAY_OPTIONS];
  return (
    <li className="flex flex-wrap items-center gap-3 py-4">
      <div className="min-w-56 flex-1">
        <div className="font-medium text-stone-900">{r.name}</div>
        <div className="text-sm text-stone-600">ขอเป็น{r.roleName} {r.days} วัน · {date(r.createdAt)}</div>
        <p className="mt-1 break-words text-sm text-stone-700">{r.reason}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <div className="w-28">
          <Select aria-label="จำนวนวันที่อนุญาต" value={days} options={options} disabled={busy} onChange={(e) => setDays(e.target.value)} />
        </div>
        <Button className="h-11" disabled={busy} onClick={() => onDecide(r.id, { approve: true, days: Number(days) })}>อนุญาต</Button>
        <Button className="h-11" variant="secondary" disabled={busy} onClick={() => onDecide(r.id, { approve: false })}>ไม่อนุญาต</Button>
      </div>
    </li>
  );
}
