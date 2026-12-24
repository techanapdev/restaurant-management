"use client";
import { POST_LABEL } from "@rm/platform/line";
import { Badge, Button, EmptyState, Switch } from "@/components/ui";
import { date, thb } from "@/lib/format";
import { offerNotes, offerText } from "../lib/offer";
import type { LineMember } from "../schema";
import { MemberCard } from "./card";
import { EmailNews } from "./email-news";

/** Promotions with public codes, the shop's posts, and the switches for messages. */
export function ShopNews({ member, busy, privacyHref, onKeep, onMarketing, onEmailNews, onEditProfile }: {
  member: LineMember;
  busy: boolean;
  onKeep: (code: string) => void;
  onMarketing: (on: boolean) => void;
  onEmailNews: (on: boolean) => void;
  onEditProfile: () => void;
  privacyHref: string;
}) {
  return (
    <>
      {member.promotions.length > 0 && (
        <MemberCard title="โปรโมชัน">
          <ul className="divide-y divide-stone-200">
            {member.promotions.map((p) => (
              <li key={p.id} className="space-y-3 py-4">
                {/* eslint-disable-next-line @next/next/no-img-element -- public picture from Storage, already resized */}
                {p.imageUrl && <img src={p.imageUrl} alt="" loading="lazy" className="aspect-[2/1] w-full rounded-[var(--brand-radius)] object-cover" />}
                <div className="flex items-center gap-3">
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">{p.promotion}</p>
                  <p className="text-sm text-stone-600">{[offerText(p), ...offerNotes(p, p.endsAt)].join(" · ")}</p>
                  {p.description && <p className="text-sm text-stone-500">{p.description}</p>}
                </div>
                {p.code === null ? <Badge>ระดับ {p.minTier} ขึ้นไป</Badge> : p.saved ? <Badge tone="success">เก็บแล้ว</Badge> : <Button variant="secondary" disabled={busy} onClick={() => p.code && onKeep(p.code)}>เก็บโค้ด</Button>}
                </div>
              </li>
            ))}
          </ul>
        </MemberCard>
      )}
      <MemberCard title="ข่าวจากร้าน">
        {member.posts.length === 0 ? (
          <EmptyState icon="bell" title="ยังไม่มีข่าว">เมนูใหม่ ข่าว และสิทธิพิเศษของสมาชิกจะอยู่ที่นี่</EmptyState>
        ) : (
          <ul className="divide-y divide-stone-100">
            {member.posts.map((p) => (
              <li key={p.id} className="flex gap-3 py-4 first:pt-0 last:pb-0">
                {/* eslint-disable-next-line @next/next/no-img-element -- menu photo from public Storage, already resized */}
                {p.imageUrl && <img src={p.imageUrl} alt="" width={80} height={80} loading="lazy" className="size-20 shrink-0 rounded-lg object-cover" />}
                <div className="min-w-0">
                  <p className="text-sm text-stone-500">{POST_LABEL[p.kind]} · {date(p.at)}</p>
                  <p className="font-semibold">{p.title}{p.price !== null && <span className="font-normal text-stone-600"> {thb(p.price)}</span>}</p>
                  {p.body && <p className="whitespace-pre-line text-sm text-stone-600">{p.body}</p>}
                  {p.endsAt && <p className="text-sm text-stone-500">ถึง {date(p.endsAt)}</p>}
                </div>
              </li>
            ))}
          </ul>
        )}
      </MemberCard>
      <MemberCard>
        <Switch label="รับข่าวสารและคูปองทาง LINE" checked={member.marketing} disabled={busy} onChange={onMarketing} className="min-h-11" />
        <p className="text-sm text-stone-500">ปิดแล้วร้านจะไม่ส่งข้อความโปรโมชันหาคุณ แต้มและคูปองที่มียังใช้ได้</p>
        {member.emailNews && <EmailNews state={member.emailNews} email={member.profile?.email ?? null} busy={busy} privacyHref={privacyHref} onChange={onEmailNews} onEditProfile={onEditProfile} />}
      </MemberCard>
    </>
  );
}
