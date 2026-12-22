"use client";
import { useState } from "react";
import { Badge, Button } from "@/components/ui";
import type { BranchPrinting } from "../schema";
import { BRIDGE_ONLINE_SECONDS } from "../constants";

type Bridge = BranchPrinting["bridges"][number];

const time = (iso: string) => new Date(iso).toLocaleString("th-TH", { dateStyle: "short", timeStyle: "short" });

export function isOnline(b: Bridge, now: number) {
  return b.lastSeenAt !== null && now - new Date(b.lastSeenAt).getTime() < BRIDGE_ONLINE_SECONDS * 1000;
}

/** Bridges of the branch: status, add (token shown once), revoke. */
export function BridgeSetup({ bridges, now, busy, onAdd, onRevoke }: {
  bridges: Bridge[];
  now: number;
  busy: boolean;
  onAdd: (name: string) => Promise<string | null>;
  onRevoke: (b: Bridge) => void;
}) {
  const [name, setName] = useState("คอมหลังร้าน");
  const [token, setToken] = useState<string | null>(null);
  const envFile = token ? `RM_URL=${typeof location === "undefined" ? "" : location.origin}\nRM_TOKEN=${token}\n` : "";

  return (
    <div className="space-y-4">
      <p className="text-sm text-stone-600">
        iPad และเบราว์เซอร์ส่งงานเข้าเครื่องพิมพ์ LAN เองไม่ได้ จึงต้องมีคอมพิวเตอร์ที่เปิดไว้ในร้าน (Windows, Mac,
        Linux หรือ Raspberry Pi ที่มี Node.js 22) รันตัวเชื่อม ตัวเชื่อมจะดึงใบครัวและใบเสร็จจากระบบไปพิมพ์ที่ IP ของแต่ละเครื่อง
      </p>
      {bridges.length > 0 && (
        <ul className="divide-y divide-stone-100">
          {bridges.map((b) => (
            <li key={b.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
              <span className="font-medium">{b.name}</span>
              {isOnline(b, now) ? <Badge tone="success">ออนไลน์</Badge> : <Badge tone="warn">ออฟไลน์</Badge>}
              <span className="text-xs text-stone-500">{b.lastSeenAt ? `ติดต่อล่าสุด ${time(b.lastSeenAt)}` : "ยังไม่เคยเชื่อมต่อ"}</span>
              <Button size="sm" variant="ghost" className="ml-auto" disabled={busy} onClick={() => onRevoke(b)}>ยกเลิกตัวเชื่อม</Button>
            </li>
          ))}
        </ul>
      )}

      {token ? (
        <div className="space-y-2 rounded-lg bg-amber-50 p-3 ring-1 ring-amber-200">
          <p className="text-sm font-medium">บันทึกไฟล์นี้เป็น <code>print-bridge.env</code> ข้างไฟล์ <code>print-bridge.mjs</code> — รหัสแสดงครั้งเดียว</p>
          <pre className="overflow-x-auto rounded bg-white p-2 font-mono text-xs ring-1 ring-stone-200">{envFile}</pre>
          <p className="text-sm">แล้วรัน <code className="rounded bg-white px-1">node --env-file=print-bridge.env print-bridge.mjs</code></p>
          <div className="flex gap-2">
            <Button size="sm" variant="secondary" onClick={() => void navigator.clipboard?.writeText(envFile)}>คัดลอก</Button>
            <Button size="sm" variant="ghost" onClick={() => setToken(null)}>เสร็จแล้ว</Button>
          </div>
        </div>
      ) : (
        <form className="flex flex-wrap items-end gap-2" onSubmit={async (e) => {
          e.preventDefault();
          setToken(await onAdd(name));
        }}>
          <label className="min-w-0 flex-1 text-sm text-stone-600">ชื่อเครื่องที่รันตัวเชื่อม
            <input required maxLength={60} value={name} onChange={(e) => setName(e.target.value)}
              className="mt-1 block h-11 w-full rounded-lg border border-stone-300 px-3" />
          </label>
          <Button type="submit" disabled={busy}>+ เพิ่มตัวเชื่อม</Button>
        </form>
      )}
    </div>
  );
}
