"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button, ErrorNotice, Icon, Panel, useConfirm } from "@/components/ui";
import { useSave } from "@/hooks/use-save";
import * as connectionsApi from "./api-client";
import type { AiApp, AiChange, ApiKey, Connections, Delivery, Webhook } from "./schema";
import { AiGuide } from "./ui/ai-guide";
import { AppList } from "./ui/app-list";
import { ApiGuide } from "./ui/api-guide";
import { ChangeList } from "./ui/change-list";
import { KeyDialog } from "./ui/key-dialog";
import { KeyList } from "./ui/key-list";
import { SecretDialog, type Secret } from "./ui/secret-dialog";
import { WebhookDialog } from "./ui/webhook-dialog";
import { WebhookList } from "./ui/webhook-list";

/** Keys for reading the shop's data, and addresses told about sales. Owner only. */
export function ConnectionsScreen({ tenantId, data, branches, siteUrl }: {
  tenantId: string;
  data: Connections;
  branches: Array<{ id: string; name: string }>;
  siteUrl: string;
}) {
  const { save, busy, error } = useSave();
  const confirm = useConfirm();
  const router = useRouter();
  const [adding, setAdding] = useState<"key" | "webhook" | null>(null);
  const [secret, setSecret] = useState<Secret | null>(null);
  const place = (branchId: string | null) => (branchId === null ? "ทุกสาขา" : (branches.find((b) => b.id === branchId)?.name ?? "สาขาที่ปิดแล้ว"));

  // A new secret closes the form and is shown this once.
  const show = (next: Secret) => {
    setAdding(null);
    setSecret(next);
    router.refresh();
  };

  async function revoke(k: ApiKey) {
    if (!(await confirm({ title: `เพิกถอนคีย์ "${k.name}"?`, description: "ระบบที่ใช้คีย์นี้จะดึงข้อมูลไม่ได้ทันที และเปิดใช้คีย์เดิมอีกไม่ได้", confirmLabel: "เพิกถอนคีย์", tone: "danger" }))) return;
    await save("เพิกถอนคีย์แล้ว", () => connectionsApi.revokeKey(k.id));
  }
  async function decide(c: AiChange, step: "approve" | "reject" | "undo") {
    if (step === "undo" && !(await confirm({ title: "ย้อนกลับการแก้ไขนี้?", description: c.kind === "setup" ? "เมนู ตัวเลือก โต๊ะ และผังที่ตั้งไว้จะถูกเอาออก แต่ประวัติการขายยังอยู่" : c.kind === "add_dishes" ? "เมนูที่เพิ่มจะไม่แสดงในเมนู แต่ประวัติการขายยังอยู่" : "ค่าจะกลับเป็นเหมือนก่อนแก้", confirmLabel: "ย้อนกลับ" }))) return;
    const done = { approve: "อนุมัติแล้ว ร้านใช้ค่าใหม่ทันที", reject: "ไม่อนุมัติแล้ว ไม่มีอะไรเปลี่ยน", undo: "ย้อนกลับแล้ว" }[step];
    await save(done, () => connectionsApi.decideChange(c.id, step));
  }
  async function disconnect(a: AiApp) {
    if (!(await confirm({ title: `ยกเลิกการเชื่อมกับ ${a.name}?`, description: "แอปจะอ่านหรือแก้ร้านไม่ได้ทันที สิ่งที่แก้ไปแล้วยังอยู่ เชื่อมใหม่ได้จากในแอป", confirmLabel: "ยกเลิกการเชื่อม", tone: "danger" }))) return;
    await save("ยกเลิกการเชื่อมแล้ว", () => connectionsApi.disconnectApp(a.id));
  }
  async function remove(w: Webhook) {
    if (!(await confirm({ title: "ลบปลายทางนี้?", description: `${w.url} จะไม่ได้รับข้อมูลอีก ประวัติการส่งจะถูกลบด้วย`, confirmLabel: "ลบปลายทาง", tone: "danger" }))) return;
    await save("ลบปลายทางแล้ว", () => connectionsApi.deleteWebhook(w.id));
  }

  return (
    <div className="space-y-6">
      {error && <ErrorNotice message={error} />}
      {(data.changes.length > 0 || data.apps.some((a) => a.scopes.length > 1)) && (
        <Panel title="สิ่งที่ AI แก้และขอแก้" description="เรื่องใหญ่รอคุณอนุมัติก่อนเสมอ ทุกอย่างย้อนกลับได้ภายใน 7 วัน และอยู่ในประวัติการแก้ไข">
          <ChangeList changes={data.changes} busy={busy} onDecide={(c, step) => void decide(c, step)} />
        </Panel>
      )}
      <AiGuide mcpUrl={`${siteUrl}/api/mcp`}><AppList apps={data.apps} place={place} busy={busy} onDisconnect={(a) => void disconnect(a)} /></AiGuide>
      <Panel title="คีย์ API" description="ใช้อ่านข้อมูลร้านได้อย่างเดียว แก้อะไรไม่ได้ และไม่มีข้อมูลลูกค้า"
        action={<Button className="shrink-0" onClick={() => setAdding("key")}><Icon name="plus" size={16} /> สร้างคีย์</Button>}>
        <KeyList keys={data.keys} place={place} busy={busy} onRevoke={revoke} />
      </Panel>
      <Panel title="แจ้งไปยังระบบอื่น (webhook)" description="ระบบส่งข้อมูลไปที่อยู่ที่ตั้งไว้ทันทีที่เกิดเหตุการณ์ ถ้าปลายทางไม่ตอบ จะลองใหม่ให้เองรวม 6 ครั้งในราว 15 ชั่วโมง"
        action={<Button className="shrink-0" onClick={() => setAdding("webhook")}><Icon name="plus" size={16} /> เพิ่มปลายทาง</Button>}>
        <WebhookList webhooks={data.webhooks} place={place} busy={busy}
          onActive={(w, on) => void save(on ? "เปิดส่งแล้ว" : "หยุดส่งแล้ว", () => connectionsApi.setWebhookActive(w.id, on))}
          onTest={(w) => void save("ส่งข้อความทดสอบแล้ว ดูผลในประวัติ", () => connectionsApi.testWebhook(w.id))}
          onResend={(d: Delivery) => void save("ส่งใหม่แล้ว ดูผลในประวัติ", () => connectionsApi.resendDelivery(d.id))}
          onRemove={(w) => void remove(w)} />
      </Panel>
      <ApiGuide baseUrl={`${siteUrl}/api/v1/open`} />
      {adding === "key" && <KeyDialog branches={branches} onClose={() => setAdding(null)}
        onCreate={async (body) => show({ kind: "key", value: (await connectionsApi.createKey(tenantId, body)).key })} />}
      {adding === "webhook" && <WebhookDialog branches={branches} onClose={() => setAdding(null)}
        onCreate={async (body) => show({ kind: "webhook", value: (await connectionsApi.createWebhook(tenantId, body)).secret })} />}
      <SecretDialog secret={secret} onClose={() => setSecret(null)} />
    </div>
  );
}
