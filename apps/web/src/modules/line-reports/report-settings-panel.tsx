"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Badge, Button, EmptyState, Field, Icon, Input, Panel, useConfirm, useToast } from "@/components/ui";
import { date } from "@/lib/format";
import * as reportsApi from "./api-client";
import type { ChatBody, LineChat, LineReportSettings } from "./schema";
import { ChatDialog } from "./ui/chat-dialog";
import { ChatRow } from "./ui/chat-row";

const message = (err: unknown) => (err instanceof Error ? err.message : "ทำรายการไม่สำเร็จ");

/** Owner: the shop's bot, and who gets the daily close in LINE. */
export function ReportSettingsPanel({ tenantId, settings }: { tenantId: string; settings: LineReportSettings }) {
  const router = useRouter();
  const toast = useToast();
  const confirm = useConfirm();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ chat: LineChat | null } | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const ready = settings.tokenSet && settings.secretSetAt !== null;
  const waiting = settings.chats.some((c) => !c.linkedAt && c.code && Date.parse(c.code.expiresAt) > now);

  // While a code is out, look for the chat it was typed in.
  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(() => {
      setNow(Date.now());
      if (document.visibilityState === "visible") router.refresh();
    }, 5000);
    return () => clearInterval(timer);
  }, [waiting, router]);

  async function run(what: string, change: () => Promise<unknown>, done?: string) {
    setBusy(what);
    setError(null);
    try {
      await change();
      if (done) toast.success(done);
      router.refresh();
      return true;
    } catch (err) {
      setError(message(err));
      if (!editing) toast.error("ทำรายการไม่สำเร็จ", message(err));
      return false;
    } finally {
      setBusy(null);
    }
  }
  const save = async (body: ChatBody) => {
    if (await run("save", () => reportsApi.saveChat(tenantId, body), body.id ? "บันทึกแล้ว" : "เพิ่มแล้ว พิมพ์รหัสในแชทเพื่อเชื่อม")) setEditing(null);
  };
  const test = (chat: LineChat) => run(chat.id, async () => {
    const result = await reportsApi.sendTest(chat.id);
    if (result.status === "sent") toast.success("ส่งทดสอบแล้ว ดูใน LINE ได้เลย");
    else toast.error("ยังส่งไม่ได้", result.message ?? undefined);
  });
  const newCode = async (chat: LineChat) => {
    const ok = !chat.linkedAt || await confirm({ title: `เชื่อมแชทอื่นแทน “${chat.label}”?`, description: chat.showSales ? "แชทเดิมจะหยุดรับสรุปยอดทันที แชทใหม่จะเห็นยอดขายตามที่ตั้งไว้" : "แชทเดิมจะหยุดรับสรุปทันที", confirmLabel: "ขอรหัสใหม่" });
    if (ok) void run(chat.id, () => reportsApi.renewCode(chat.id));
  };
  const remove = async (chat: LineChat) => {
    if (await confirm({ title: `ลบ “${chat.label}”?`, description: "แชทนี้จะไม่ได้รับสรุปยอด และบอทจะไม่ตอบอีก", confirmLabel: "ลบ", tone: "danger" })) {
      void run(chat.id, () => reportsApi.removeChat(chat.id), "ลบแล้ว");
    }
  };
  const copy = (text: string) => navigator.clipboard.writeText(text).then(() => toast.success("คัดลอกแล้ว"), () => toast.error("คัดลอกไม่ได้"));
  const branchNames = new Map(settings.branches.map((b) => [b.id, b.name]));

  return (
    <>
      <SecretPanel tenantId={tenantId} secretSetAt={settings.secretSetAt} busy={busy === "secret"} onCopy={copy}
        save={(secret) => run("secret", () => reportsApi.saveSecret(tenantId, secret), secret ? "บันทึก Channel secret แล้ว" : "ลบ Channel secret แล้ว")} />
      <Panel title="สรุปปิดยอดทาง LINE" description="แชทที่เพิ่มจะรู้แค่ว่าสาขาไหนปิดยอดแล้ว จนกว่าคุณจะเปิดให้เห็นยอดขายทีละแชท LINE นับโควตาตามจำนวนคนในกลุ่ม"
        action={ready && settings.chats.length > 0 && <Button size="sm" onClick={() => { setError(null); setEditing({ chat: null }); }}><Icon name="plus" size={16} />เพิ่ม</Button>}>
        {!ready ? (
          <EmptyState icon="info" title="เชื่อม Messaging API ให้ครบก่อน">ใส่ทั้ง Channel access token และ Channel secret ด้านบน</EmptyState>
        ) : settings.chats.length === 0 ? (
          <EmptyState icon="users" title="ยังไม่มีผู้รับ" action={<Button onClick={() => { setError(null); setEditing({ chat: null }); }}>เพิ่มผู้รับ</Button>}>
            เพิ่มเจ้าของร้าน ผู้จัดการ หรือกลุ่ม LINE ของร้าน
          </EmptyState>
        ) : (
          <ul className="divide-y divide-stone-100">
            {settings.chats.map((chat) => (
              <ChatRow key={chat.id} chat={chat} now={now} branchNames={branchNames} busy={busy === chat.id} onCopy={copy}
                onEdit={() => { setError(null); setEditing({ chat }); }} onCode={() => void newCode(chat)} onTest={() => void test(chat)} onRemove={() => void remove(chat)} />
            ))}
          </ul>
        )}
      </Panel>
      {editing && (
        <ChatDialog key={editing.chat?.id ?? "new"} chat={editing.chat} branches={settings.branches} busy={busy === "save"} error={error}
          onSave={(body) => void save(body)} onClose={() => setEditing(null)} />
      )}
    </>
  );
}

function SecretPanel({ tenantId, secretSetAt, busy, save, onCopy }: {
  tenantId: string;
  secretSetAt: string | null;
  busy: boolean;
  save: (secret: string | null) => Promise<boolean>;
  onCopy: (text: string) => void;
}) {
  const confirm = useConfirm();
  const [secret, setSecret] = useState("");
  const [bad, setBad] = useState(false);
  const path = `/api/v1/webhooks/line/${tenantId}`;
  return (
    <Panel title="บอทของร้าน" action={<Badge tone={secretSetAt ? "success" : "neutral"}>{secretSetAt ? "เชื่อมแล้ว" : "ยังไม่ได้เชื่อม"}</Badge>}
      description="ให้ LINE OA ของร้านเข้ากลุ่ม ส่งสรุปยอด และตอบคำถามได้">
      <form className="space-y-4" onSubmit={async (e) => {
        e.preventDefault();
        const value = secret.trim().toLowerCase();
        setBad(!/^[0-9a-f]{32}$/.test(value));
        if (/^[0-9a-f]{32}$/.test(value) && await save(value)) setSecret("");
      }}>
        <ol className="list-decimal space-y-1 pl-5 text-sm text-stone-600">
          <li>กด “ตั้ง Webhook URL ให้” ที่ “ความพร้อมของ LINE” ด้านบน (หรือวาง URL ด้านล่างเองในแท็บ Messaging API) แล้วเปิด Use webhook ใน LINE Developers Console</li>
          <li>เปิด Allow bot to join group chats</li>
          <li>คัดลอก Channel secret จากแท็บ Basic settings มาใส่ที่นี่ แล้วกด “ทดสอบ webhook” ด้านบน</li>
        </ol>
        <div className="flex flex-wrap items-center gap-2 rounded-lg bg-stone-50 p-3 text-sm">
          <span className="text-stone-500">Webhook URL</span>
          <code className="min-w-0 basis-full break-all sm:flex-1 sm:basis-0">{path}</code>
          <Button size="sm" variant="secondary" onClick={() => onCopy(window.location.origin + path)}><Icon name="copy" size={15} />คัดลอก URL เต็ม</Button>
        </div>
        <Field label="Channel secret" error={bad ? "ต้องเป็นตัวเลขและ a-f รวม 32 ตัว" : null}
          hint={secretSetAt ? `ตั้งไว้เมื่อ ${date(secretSetAt)} ใส่ใหม่เพื่อเปลี่ยน` : "เก็บแบบเข้ารหัส บันทึกแล้วจะไม่แสดงอีก"}>
          <Input type="password" autoComplete="off" maxLength={64} value={secret} onChange={(e) => setSecret(e.target.value)} />
        </Field>
        <div className="flex flex-wrap justify-end gap-2">
          {secretSetAt && (
            <Button variant="ghost" disabled={busy} onClick={async () => {
              if (await confirm({ title: "เลิกเชื่อมบอท?", description: "บอทจะหยุดตอบและเชื่อมแชทใหม่ไม่ได้ สรุปยอดยังส่งไปที่แชทเดิม", confirmLabel: "ลบ secret", tone: "danger" })) void save(null);
            }}>เลิกเชื่อม</Button>
          )}
          <Button type="submit" loading={busy} disabled={!secret.trim()}>บันทึก secret</Button>
        </div>
      </form>
    </Panel>
  );
}
