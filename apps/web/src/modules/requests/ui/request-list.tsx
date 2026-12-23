import Link from "next/link";
import { Badge, Button, EmptyState, Input, LinkButton } from "@/components/ui";
import { cn } from "@/lib/cn";
import { date, num, time } from "@/lib/format";
import { PAGE_SIZE, REQUEST_STATUSES, STATUS_TAB, STATUS_TONE, statusLabel, TOPIC_LABEL } from "../constants";
import type { RequestPage, RequestSearch } from "../schema";

function href(s: Partial<RequestSearch>) {
  const q = new URLSearchParams();
  if (s.status) q.set("status", s.status);
  if (s.q) q.set("q", s.q);
  if (s.page && s.page > 1) q.set("page", String(s.page));
  return q.size ? `/requests?${q}` : "/requests";
}

/** Shops that contacted us: filter by status, search, one page at a time. */
export function RequestList({ data, search }: { data: RequestPage; search: RequestSearch }) {
  const all = REQUEST_STATUSES.reduce((n, s) => n + data.counts[s], 0);
  const total = search.status ? data.counts[search.status] : all;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const tabs = [{ status: undefined, label: "ทั้งหมด", count: all }, ...REQUEST_STATUSES.map((s) => ({ status: s, label: STATUS_TAB[s], count: data.counts[s] }))];
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav aria-label="สถานะ" className="-mx-4 flex overflow-x-auto px-4 sm:mx-0 sm:px-0">
          {tabs.map((t) => (
            <Link key={t.label} href={href({ status: t.status, q: search.q })} aria-current={t.status === search.status ? "page" : undefined}
              className={cn("flex h-11 shrink-0 items-center gap-1.5 border-b-2 px-3 text-sm font-medium",
                t.status === search.status ? "border-brand-700 text-brand-800" : "border-transparent text-stone-600 hover:text-stone-900")}>
              {t.label}<span className="font-normal tabular-nums text-stone-500">{num(t.count)}</span>
            </Link>
          ))}
        </nav>
        <form action="/requests" className="flex w-full gap-2 sm:w-auto">
          {search.status && <input type="hidden" name="status" value={search.status} />}
          <Input name="q" type="search" defaultValue={search.q ?? ""} maxLength={100} aria-label="ค้นหาคำขอ" placeholder="ชื่อร้าน ผู้ติดต่อ เบอร์ อีเมล" className="sm:w-64" />
          <Button type="submit" variant="secondary" className="h-11">ค้นหา</Button>
        </form>
      </div>

      {data.rows.length === 0 ? (
        <EmptyState icon="users" title={search.q || search.status || search.page > 1 ? "ไม่พบคำขอที่ตรงกับตัวกรอง" : "ยังไม่มีคำขอ"}>
          {search.q || search.status || search.page > 1
            ? <Link href="/requests" className="font-medium text-brand-800 underline">ดูทั้งหมด</Link>
            : "ร้านที่กรอกฟอร์มหน้าเว็บ หรือกดขอให้ติดต่อกลับในระบบ จะขึ้นที่นี่"}
        </EmptyState>
      ) : (
        <ul className="divide-y divide-stone-100 rounded-xl border border-stone-200 bg-white">
          {data.rows.map((r) => (
            <li key={r.id} className="relative grid gap-1 px-5 py-4 hover:bg-stone-50 sm:grid-cols-[minmax(0,1fr)_11rem_9rem] sm:items-center sm:gap-4">
              <div className="min-w-0">
                <Link href={`/requests/${r.id}`} className="font-medium text-stone-900 after:absolute after:inset-0 hover:underline">{r.shopName}</Link>
                <p className="truncate text-sm text-stone-600">
                  {r.contactName} · {r.fromShop ? (r.topic ? TOPIC_LABEL[r.topic] : "ร้านในระบบ") : "ร้านใหม่จากหน้าเว็บ"}
                  {r.partnerName && ` · ${r.partnerName}`}
                </p>
              </div>
              <div className="text-sm">
                <Badge tone={STATUS_TONE[r.status]}>{statusLabel(r.status, r.fromShop)}</Badge>
                <p className="mt-0.5 truncate text-stone-500">{r.assignee ?? "ยังไม่มีผู้รับเรื่อง"}</p>
              </div>
              <time dateTime={r.createdAt} className="text-sm text-stone-500 sm:text-right">{date(r.createdAt)} {time(r.createdAt)}</time>
            </li>
          ))}
        </ul>
      )}

      {pages > 1 && (
        <nav aria-label="หน้า" className="flex items-center justify-between gap-3 text-sm text-stone-600">
          {search.page > 1 ? <LinkButton href={href({ ...search, page: search.page - 1 })} size="sm">ก่อนหน้า</LinkButton> : <span />}
          <span className="tabular-nums">หน้า {num(search.page)} จาก {num(pages)} · {num(total)} รายการ</span>
          {search.page < pages ? <LinkButton href={href({ ...search, page: search.page + 1 })} size="sm">ถัดไป</LinkButton> : <span />}
        </nav>
      )}
    </div>
  );
}
