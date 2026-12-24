"use client";
import { Button, Icon, useConfirm } from "@/components/ui";
import type { LineMember } from "../schema";
import { MemberCard } from "./card";

const when = (iso: string) =>
  new Intl.DateTimeFormat("th-TH", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Bangkok" }).format(new Date(iso));

/** Their coming bookings, and the branches that take new ones or orders ahead. */
export function Bookings({ bookingHref, member, busy, onCancel }: {
  bookingHref: (branchId: string) => string;
  member: Pick<LineMember, "bookings" | "branches" | "orderBranches">;
  busy: boolean;
  onCancel: (bookingId: string) => void;
}) {
  const confirm = useConfirm();
  async function cancel(b: LineMember["bookings"][number]) {
    if (await confirm({ title: "ยกเลิกการจองนี้?", description: `${b.branch} ${when(b.startsAt)} ${b.party} คน`, confirmLabel: "ยกเลิกการจอง", tone: "danger" })) onCancel(b.id);
  }
  return (
    <>
      {member.bookings.length > 0 && (
        <MemberCard title="การจองของฉัน">
          <ul className="divide-y divide-stone-100">
            {member.bookings.map((b) => (
              <li key={b.id} className="flex items-center justify-between gap-3 py-3">
                <div className="min-w-0"><p className="font-semibold">{when(b.startsAt)} น.</p><p className="text-sm text-stone-600">{b.branch} · {b.party} คน</p></div>
                <Button variant="ghost" disabled={busy} onClick={() => void cancel(b)}>ยกเลิก</Button>
              </li>
            ))}
          </ul>
        </MemberCard>
      )}
      {member.branches.length > 0 && (
        <MemberCard title="จองโต๊ะ">
          <ul className="divide-y divide-stone-100">
            {member.branches.map((b) => (
              <li key={b.id}>
                {/* A full page load: the booking page has its own content security policy. */}
                <a href={bookingHref(b.id)} className="flex min-h-12 items-center justify-between gap-3 py-2 font-medium">
                  {b.name}<Icon name="chevron-right" />
                </a>
              </li>
            ))}
          </ul>
        </MemberCard>
      )}
      {member.orderBranches.length > 0 && (
        <MemberCard title="สั่งล่วงหน้า">
          <ul className="divide-y divide-stone-100">
            {member.orderBranches.map((b) => (
              <li key={b.id}>
                <a href={`/order/${b.id}`} className="flex min-h-12 items-center justify-between gap-3 py-2 font-medium">
                  <span>{b.name}{b.delivery && <span className="ml-2 text-sm font-normal text-stone-600">มีบริการส่ง</span>}</span><Icon name="chevron-right" />
                </a>
              </li>
            ))}
          </ul>
        </MemberCard>
      )}
    </>
  );
}
