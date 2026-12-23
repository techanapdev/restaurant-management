"use client";
import { useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import { Badge, Button, Dialog, ErrorNotice, Field, Input, Panel, useConfirm, useToast } from "@/components/ui";
import { useActionRunner } from "@/hooks/use-action-runner";
import { date, num } from "@/lib/format";
import * as partnersApi from "./api-client";
import type { PartnerDetail, PartnerMember } from "./schema";
import { AddMemberForm } from "./ui/add-member-form";
import { MemberList } from "./ui/member-list";
import { PartnerShops } from "./ui/partner-shops";

/** One partner: its name and status, who is on its team, and its shops. Platform admins only. */
export function PartnerScreen({ partner: p }: { partner: PartnerDetail }) {
  const router = useRouter();
  const confirm = useConfirm();
  const toast = useToast();
  const [error, setError] = useState<string | null>(null);
  const [renaming, setRenaming] = useState(false);
  const [link, setLink] = useState<{ email: string; token: string } | null>(null);
  const refresh = useCallback(() => router.refresh(), [router]);
  const { busy, run } = useActionRunner(setError, refresh);

  async function setActive(active: boolean) {
    if (!active && !(await confirm({
      title: `ระงับ ${p.name}?`, tone: "danger", confirmLabel: "ระงับพาร์ตเนอร์",
      description: `ทุกคนในทีมเข้าร้านที่ดูแลไม่ได้ทันที และเปิดร้านใหม่ไม่ได้ ร้านทั้ง ${num(p.shops.length)} ร้านยังขายได้ตามปกติ`,
    }))) return;
    if (await run(() => partnersApi.updatePartner(p.id, { active }))) toast.success(active ? "เปิดใช้พาร์ตเนอร์แล้ว" : "ระงับพาร์ตเนอร์แล้ว");
  }

  async function remove(m: PartnerMember) {
    if (!(await confirm({
      title: `เอา ${m.name} ออกจากทีม?`, tone: "danger", confirmLabel: "เอาออกจากทีม",
      description: m.shopsOpen > 0 ? `สิทธิ์เข้าร้าน ${num(m.shopsOpen)} ร้านที่ใช้อยู่จะสิ้นสุดทันที` : "จะไม่เห็นร้านและคำขอของพาร์ตเนอร์นี้อีก",
    }))) return;
    if (await run(() => partnersApi.removeMember(p.id, m.userId))) toast.success(`เอา ${m.name} ออกจากทีมแล้ว`);
  }

  async function rename(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const name = String(new FormData(e.currentTarget).get("name")).trim();
    if (await run(() => partnersApi.updatePartner(p.id, { name }))) setRenaming(false);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3 border-y border-stone-200 py-3">
        <p className="min-w-0 flex-1 text-sm text-stone-600">
          {p.active ? <Badge tone="success" dot>ใช้งานอยู่</Badge> : <Badge tone="danger" dot>ระงับอยู่ ทีมเข้าร้านและเปิดร้านใหม่ไม่ได้</Badge>}
          <span className="ml-3">เริ่ม {date(p.createdAt)}</span>
        </p>
        <Button variant="secondary" size="sm" disabled={busy} onClick={() => setRenaming(true)}>เปลี่ยนชื่อ</Button>
        {p.active
          ? <Button variant="ghost" size="sm" disabled={busy} onClick={() => void setActive(false)}>ระงับพาร์ตเนอร์</Button>
          : <Button size="sm" disabled={busy} onClick={() => void setActive(true)}>เปิดใช้อีกครั้ง</Button>}
      </div>
      {error && !renaming && <ErrorNotice message={error} />}

      <Panel title="คนในทีม" description="เห็นร้านทุกร้านของพาร์ตเนอร์ แต่เข้าไปตั้งค่าได้เมื่อเจ้าของร้านให้สิทธิ์">
        <AddMemberForm busy={busy} link={link}
          onAdd={async (email) => {
            setLink(null);
            const ok = await run(() => partnersApi.addMember(p.id, email));
            if (ok) toast.success("เพิ่มเข้าทีมแล้ว");
            return !!ok;
          }}
          onInvite={async (email) => {
            setLink(null);
            const made = await run(() => partnersApi.inviteMember(p.id, email));
            if (made) setLink({ email, token: made.token });
            return !!made;
          }} />
        <MemberList members={p.members} invitations={p.invitations} busy={busy} onRemove={(m) => void remove(m)}
          onRevoke={(id) => { setLink(null); void run(() => partnersApi.revokeInvitation(p.id, id)); }} />
      </Panel>

      <Panel title="ร้าน" description={`${num(p.shops.length)} ร้าน`}><PartnerShops shops={p.shops} /></Panel>

      <Dialog open={renaming} title="เปลี่ยนชื่อพาร์ตเนอร์" size="sm" onClose={() => { setRenaming(false); setError(null); }}>
        <form onSubmit={rename} className="space-y-4">
          <Field label="ชื่อพาร์ตเนอร์"><Input name="name" defaultValue={p.name} required maxLength={120} /></Field>
          {error && <ErrorNotice message={error} />}
          <Button type="submit" loading={busy} className="w-full">บันทึกชื่อ</Button>
        </form>
      </Dialog>
    </div>
  );
}
