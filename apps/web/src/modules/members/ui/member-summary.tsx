import { Stat, StatRow } from "@/components/ui";
import { num } from "@/lib/format";
import type { MemberOverview } from "../schema";

/** How many members the shop has, how many just joined, and how many it may send news to. */
export function MemberSummary({ overview: o }: { overview: MemberOverview }) {
  const share = (n: number) => (o.members ? `${Math.round((n / o.members) * 100)}% ของสมาชิก` : undefined);
  return (
    <div className="space-y-2">
    <StatRow>
      <Stat label="สมาชิกทั้งหมด" value={num(o.members)} hint={o.notMembers ? `อีก ${num(o.notMembers)} คนยังไม่ได้ยินยอม` : undefined} />
      <Stat label={`สมัครใหม่ ${o.days} วัน`} value={num(o.joined)} hint={`${o.days} วันก่อนหน้า ${num(o.joinedBefore)} คน`} />
      <Stat label="ยินยอมรับข่าวสาร" value={num(o.marketing)} hint={share(o.marketing)} />
      {o.birthdays === null
        ? <Stat label="เชื่อม LINE" value={num(o.onLine)} hint={share(o.onLine)} />
        : <Stat label="เกิดเดือนนี้" value={num(o.birthdays)} hint="จากคนที่ใส่วันเกิด" />}
    </StatRow>
    {o.tiers.length > 0 && <p className="text-sm text-stone-600">{o.tiers.map((t) => `${t.name} ${num(t.members)} คน`).join(" · ")}</p>}
    </div>
  );
}
