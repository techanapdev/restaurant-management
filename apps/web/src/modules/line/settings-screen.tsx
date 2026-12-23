"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Badge, Button, ErrorNotice, Field, Icon, Input, Panel, useConfirm, useToast } from "@/components/ui";
import { date } from "@/lib/format";
import * as lineApi from "./api-client";
import type { LineSettings } from "./schema";

/** Owner: connect the shop's LINE (Login channel, LIFF app, messaging token). */
export function LineSettingsScreen({ tenantId, settings }: { tenantId: string; settings: LineSettings }) {
  const router = useRouter();
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<{ where: string; message: string } | null>(null);

  async function save(where: string, change: () => Promise<unknown>, done: string) {
    setBusy(where);
    setError(null);
    try {
      await change();
      toast.success(done);
      router.refresh();
      return true;
    } catch (err) {
      setError({ where, message: err instanceof Error ? err.message : "บันทึกไม่สำเร็จ" });
      return false;
    } finally {
      setBusy(null);
    }
  }
  const part = (where: string) => ({
    busy: busy === where,
    error: error?.where === where ? error.message : null,
    save: (change: () => Promise<unknown>, done: string) => save(where, change, done),
  });

  return (
    <div className="space-y-6">
      <LoginPanel tenantId={tenantId} settings={settings} {...part("login")} />
      <TokenPanel tenantId={tenantId} tokenSetAt={settings.tokenSetAt} {...part("token")} />
    </div>
  );
}

interface PartProps {
  busy: boolean;
  error: string | null;
  save: (change: () => Promise<unknown>, done: string) => Promise<boolean>;
}

const Connected = ({ on }: { on: boolean }) => <Badge tone={on ? "success" : "neutral"}>{on ? "เชื่อมแล้ว" : "ยังไม่ได้เชื่อม"}</Badge>;

function LoginPanel({ tenantId, settings, busy, error, save }: { tenantId: string; settings: LineSettings } & PartProps) {
  const toast = useToast();
  const [channelId, setChannelId] = useState(settings.channelId ?? "");
  const [liffId, setLiffId] = useState(settings.liffId ?? "");
  const path = `/liff/${tenantId}`;
  const connected = Boolean(settings.channelId && settings.liffId);

  return (
    <Panel title="LINE Login และ LIFF" action={<Connected on={connected} />}
      description="ให้ลูกค้าสมัครสมาชิก ดูแต้มและคูปอง และชวนเพื่อนจากใน LINE">
      <form className="space-y-4" onSubmit={(e) => {
        e.preventDefault();
        void save(() => lineApi.saveSettings(tenantId, { channelId: channelId.trim() || null, liffId: liffId.trim() || null }), "บันทึกการเชื่อม LINE แล้ว");
      }}>
        <ol className="list-decimal space-y-1 pl-5 text-sm text-stone-600">
          <li>สร้าง LINE Login channel ใน LINE Developers Console (Provider เดียวกับ LINE OA ของร้าน)</li>
          <li>เพิ่ม LIFF app: ใส่ Endpoint URL ด้านล่าง เลือก scope openid และ profile แล้วเปิด Share target picker</li>
          <li>คัดลอก Channel ID และ LIFF ID มาใส่ที่นี่</li>
        </ol>
        <div className="flex flex-wrap items-center gap-2 rounded-lg bg-stone-50 p-3 text-sm">
          <span className="text-stone-500">Endpoint URL</span>
          <code className="min-w-0 basis-full break-all sm:flex-1 sm:basis-0">{path}</code>
          <Button size="sm" variant="secondary" onClick={async () => {
            await navigator.clipboard.writeText(window.location.origin + path).then(() => toast.success("คัดลอก Endpoint URL แล้ว"), () => toast.error("คัดลอกไม่ได้"));
          }}><Icon name="copy" size={15} />คัดลอก URL เต็ม</Button>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Channel ID (LINE Login)">
            <Input inputMode="numeric" autoComplete="off" placeholder="1234567890" value={channelId} onChange={(e) => setChannelId(e.target.value)} />
          </Field>
          <Field label="LIFF ID">
            <Input autoComplete="off" spellCheck={false} placeholder="1234567890-AbCdEfGh" value={liffId} onChange={(e) => setLiffId(e.target.value)} />
          </Field>
        </div>
        {error && <ErrorNotice message={error} />}
        <div className="flex justify-end"><Button type="submit" loading={busy}>บันทึก</Button></div>
      </form>
    </Panel>
  );
}

function TokenPanel({ tenantId, tokenSetAt, busy, error, save }: { tenantId: string; tokenSetAt: string | null } & PartProps) {
  const confirm = useConfirm();
  const [token, setToken] = useState("");
  return (
    <Panel title="LINE Messaging API" action={<Connected on={tokenSetAt !== null} />}
      description="ใช้ส่งคูปองให้สมาชิกที่ยินยอมรับข่าวสาร แต่ละข้อความนับในโควตา LINE OA ของร้าน">
      <form className="space-y-4" onSubmit={async (e) => {
        e.preventDefault();
        if (await save(() => lineApi.saveToken(tenantId, token.trim()), "บันทึก token แล้ว")) setToken("");
      }}>
        <Field label="Channel access token (long-lived)"
          hint={tokenSetAt ? `ตั้งไว้เมื่อ ${date(tokenSetAt)} ระบบเก็บแบบเข้ารหัสและไม่แสดงอีก ใส่ใหม่เพื่อเปลี่ยน` : "เก็บแบบเข้ารหัส บันทึกแล้วจะไม่แสดงอีก"}>
          <Input type="password" autoComplete="off" value={token} maxLength={400} onChange={(e) => setToken(e.target.value)} />
        </Field>
        {error && <ErrorNotice message={error} />}
        <div className="flex flex-wrap justify-end gap-2">
          {tokenSetAt && (
            <Button variant="ghost" disabled={busy} onClick={async () => {
              const ok = await confirm({ title: "เลิกเชื่อม Messaging API?", description: "ระบบจะลบ token และส่งคูปองทาง LINE ไม่ได้จนกว่าจะใส่ใหม่", confirmLabel: "ลบ token", tone: "danger" });
              if (ok) void save(() => lineApi.saveToken(tenantId, null), "ลบ token แล้ว");
            }}>เลิกเชื่อม</Button>
          )}
          <Button type="submit" loading={busy} disabled={token.trim().length < 50}>บันทึก token</Button>
        </div>
      </form>
    </Panel>
  );
}
