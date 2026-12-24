"use client";
import { useState } from "react";
import { POST_LABEL } from "@rm/platform/line";
import { Badge, Button, Dialog, EmptyState, ErrorNotice, Tabs, useConfirm } from "@/components/ui";
import { date, num } from "@/lib/format";
import { EMAIL, MemberSender } from "@/modules/line/member-sender";
import * as areaApi from "./api-client";
import { useSave } from "@/hooks/use-save";
import type { MemberPost } from "./schema";
import { PostForm } from "./ui/post-form";

/** News, new dishes and perks on the member page; each can also be sent on LINE or by email. */
export function PostsPanel({ tenantId, posts, menuItems, tiers, now }: {
  tenantId: string;
  posts: MemberPost[];
  menuItems: ReadonlyArray<{ id: string; name: string }>;
  tiers: ReadonlyArray<{ id: string; name: string }>;
  /** When the page was made, so "over" is the same on the server and here. */
  now: string;
}) {
  const confirm = useConfirm();
  const { save, busy, error, clear } = useSave();
  const [editing, setEditing] = useState<MemberPost | "new" | null>(null);
  const open = (e: MemberPost | "new") => { clear(); setEditing(e); };

  async function remove(p: MemberPost) {
    if (await confirm({ title: `ลบ “${p.title}”?`, description: "หายจากหน้าสมาชิก ข้อความและอีเมลที่ส่งไปแล้วยังอยู่กับลูกค้า", confirmLabel: "ลบ", tone: "danger" })) {
      await save("ลบแล้ว", () => areaApi.deletePost(p.id));
    }
  }

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-stone-600">แสดงในหน้าสมาชิกทันที ส่งทาง LINE หรืออีเมลได้เฉพาะคนที่ยินยอมรับทางนั้น</p>
        {posts.length > 0 && <Button onClick={() => open("new")}>เขียนประกาศ</Button>}
      </div>
      {error && editing === null && <ErrorNotice message={error} />}
      {posts.length === 0 ? (
        <EmptyState title="ยังไม่มีประกาศ" icon="bell" action={<Button onClick={() => open("new")}>เขียนประกาศแรก</Button>}>
          บอกสมาชิกเรื่องเมนูใหม่ ข่าวของร้าน หรือสิทธิพิเศษ
        </EmptyState>
      ) : (
        <ul className="space-y-4">
          {posts.map((p) => {
            const over = p.endsAt !== null && p.endsAt <= now;
            return (
              <li key={p.id} className="rounded-xl border border-stone-200 bg-white p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1 basis-52">
                    <p className="flex flex-wrap items-center gap-2 font-semibold text-stone-900">
                      {p.title}<Badge tone="brand">{POST_LABEL[p.kind]}</Badge>
                      {!p.active ? <Badge>ซ่อนอยู่</Badge> : over && <Badge>หมดเวลา</Badge>}
                    </p>
                    {p.body && <p className="mt-1 whitespace-pre-line text-sm text-stone-600">{p.body}</p>}
                    <p className="mt-1 text-sm text-stone-500">{date(p.createdAt)}{p.endsAt && ` ถึง ${date(p.endsAt)}`}</p>
                  </div>
                  <div className="flex gap-2">
                    <Button size="sm" variant="secondary" onClick={() => open(p)}>แก้ไข</Button>
                    <Button size="sm" variant="ghost" disabled={busy} onClick={() => void remove(p)}>ลบ</Button>
                  </div>
                </div>
                <div className="mt-4 border-t border-stone-100 pt-4">
                  <PostSender post={p} usable={p.active && !over} tiers={tiers} />
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <Dialog open={editing !== null} onClose={() => !busy && setEditing(null)} title={editing === "new" ? "เขียนประกาศ" : "แก้ไขประกาศ"}>
        {editing && (
          <PostForm key={editing === "new" ? "new" : editing.id} initial={editing === "new" ? undefined : editing} menuItems={menuItems} busy={busy} error={error}
            onCancel={() => setEditing(null)}
            onSubmit={(body) => void save(editing === "new" ? "ลงประกาศแล้ว" : "บันทึกแล้ว", () =>
              editing === "new" ? areaApi.createPost(tenantId, body) : areaApi.updatePost(editing.id, body)).then((ok) => { if (ok) setEditing(null); })} />
        )}
      </Dialog>
    </section>
  );
}

/** Sending one post, by LINE or by email. */
function PostSender({ post, usable, tiers }: { post: MemberPost; usable: boolean; tiers: ReadonlyArray<{ id: string; name: string }> }) {
  const [by, setBy] = useState<"line" | "email">("line");
  const shared = { id: post.id, what: "ประกาศ", usable, tiers };
  return (
    <div className="space-y-3">
      <Tabs label="ช่องทางส่ง" value={by} onChange={setBy} options={[{ value: "line", label: "LINE" }, { value: "email", label: "อีเมล" }]} />
      {by === "line" ? (
        <MemberSender key="line" {...shared}
          confirmation={(n) => ({ title: `ส่ง “${post.title}” ทาง LINE?`, description: `ส่งข้อความถึงสมาชิก ${num(n)} คน ใช้โควตาข้อความของร้าน ${num(n)} ข้อความ` })}
          noneLeft="ส่งได้เฉพาะสมาชิกที่เชื่อม LINE ยินยอมรับข่าวสาร และยังไม่เคยได้ประกาศนี้"
          fetchStatus={areaApi.fetchPostStatus} queue={areaApi.queuePost} sendRound={areaApi.sendPost} />
      ) : (
        <MemberSender key="email" channel={EMAIL} {...shared}
          confirmation={(n) => ({ title: `ส่ง “${post.title}” ทางอีเมล?`, description: `ส่งอีเมลถึงสมาชิก ${num(n)} คน ส่งแล้วเรียกคืนไม่ได้` })}
          noneLeft="ส่งได้เฉพาะสมาชิกที่เปิดรับข่าวทางอีเมล ยืนยันอีเมลแล้ว และยังไม่เคยได้ประกาศนี้ทางอีเมล"
          fetchStatus={areaApi.fetchPostEmailStatus} queue={areaApi.queuePostEmail} sendRound={areaApi.sendPostEmail} />
      )}
    </div>
  );
}
