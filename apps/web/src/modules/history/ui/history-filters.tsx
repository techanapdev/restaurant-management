import Link from "next/link";
import { addDays } from "@rm/platform/staff-transfers";
import { Button, Field, Input, Select } from "@/components/ui";
import { cn } from "@/lib/cn";
import { filterParams, TYPE_OPTIONS } from "../constants";
import type { HistoryFilter } from "../schema";

const RANGES = [{ label: "วันนี้", days: 1 }, { label: "7 วัน", days: 7 }, { label: "30 วัน", days: 30 }];

/** Dates, branch, person and type. A plain GET form: the address holds the filter. */
export function HistoryFilters({ action, filter, today, branches, people }: {
  action: string;
  filter: HistoryFilter;
  today: string;
  branches: ReadonlyArray<{ id: string; name: string }>;
  people: ReadonlyArray<{ id: string; name: string }>;
}) {
  return (
    <div className="space-y-3">
      <nav aria-label="ช่วงเวลา" className="flex gap-2">
        {RANGES.map((r) => {
          const from = addDays(today, 1 - r.days);
          const on = filter.to === today && filter.from === from;
          return (
            <Link key={r.days} href={`${action}?${filterParams({ ...filter, from, to: today })}`} aria-current={on ? "true" : undefined}
              className={cn("flex h-11 items-center rounded-lg border px-4 text-sm font-medium",
                on ? "border-stone-900 bg-stone-900 text-white" : "border-stone-300 text-stone-700 hover:bg-stone-50")}>
              {r.label}
            </Link>
          );
        })}
      </nav>
      <form action={action} className="grid grid-cols-2 items-end gap-3 lg:grid-cols-[repeat(5,minmax(0,1fr))_auto]">
        <Field label="ตั้งแต่"><Input type="date" name="from" required max={today} defaultValue={filter.from} /></Field>
        <Field label="ถึง"><Input type="date" name="to" required max={today} defaultValue={filter.to} /></Field>
        <Field label="สาขา">
          <Select name="branch" defaultValue={filter.branch ?? ""} options={[{ value: "", label: "ทุกสาขา" }, ...branches.map((b) => ({ value: b.id, label: b.name }))]} />
        </Field>
        <Field label="คนทำ">
          <Select name="person" defaultValue={filter.person ?? ""} options={[{ value: "", label: "ทุกคน" }, ...people.map((p) => ({ value: p.id, label: p.name }))]} />
        </Field>
        <Field label="ประเภท" className="col-span-2 lg:col-span-1"><Select name="type" defaultValue={filter.type} options={TYPE_OPTIONS} /></Field>
        <Button type="submit" variant="secondary" className="col-span-2 h-11 lg:col-span-1">ดูรายการ</Button>
      </form>
    </div>
  );
}
