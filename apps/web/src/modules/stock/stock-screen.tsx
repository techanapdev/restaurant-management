"use client";
import { useMemo, useState } from "react";
import { byUrgency, daysLeft, stockLevel, stockValue, toBaht, type StockLevel } from "@rm/restaurant";
import { Badge, Button, Card, Dialog, DropdownMenu, EmptyState, ErrorNotice, Icon, Input, LinkButton, Stat, StatRow, Switch } from "@/components/ui";
import { useSave } from "@/hooks/use-save";
import { num, thb } from "@/lib/format";
import * as stockApi from "./api-client";
import type { RecordKind, StockItem, StockOverview } from "./schema";
import { AlertForm } from "./ui/alert-form";
import { amount } from "./ui/amount";
import { MoveList } from "./ui/move-list";
import { RecordForm } from "./ui/record-form";

const LEVEL: Record<StockLevel, { label: string; tone: "danger" | "warn" | "neutral" } | null> = {
  out: { label: "หมด", tone: "danger" }, low: { label: "ใกล้หมด", tone: "warn" }, untracked: { label: "ยังไม่เคยนับ", tone: "neutral" }, ok: null,
};
const TITLE: Record<RecordKind | "alert" | "history", string> = {
  receive: "รับของ", waste: "ของเสีย", count: "นับของ", alert: "จุดเตือนใกล้หมด", history: "ประวัติ",
};

/** What a branch has left, with what needs buying first. */
export function StockScreen({ branchId, stock, recipesHref }: { branchId: string; stock: StockOverview; recipesHref: string | null }) {
  const { save, busy, error, clear } = useSave();
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState<{ item: StockItem; what: keyof typeof TITLE } | null>(null);
  const items = useMemo(() => byUrgency(stock.items), [stock.items]);
  const shown = items.filter((i) => i.name.toLowerCase().includes(search.trim().toLowerCase()));
  const count = (...levels: StockLevel[]) => items.filter((i) => levels.includes(stockLevel(i))).length;
  const close = () => { if (!busy) { clear(); setOpen(null); } };
  const done = (ok: boolean) => { if (ok) setOpen(null); };

  if (items.length === 0) {
    return (
      <Card><EmptyState icon="utensils" title="ยังไม่มีวัตถุดิบ" action={recipesHref && <LinkButton href={recipesHref}>ใส่วัตถุดิบและสูตร</LinkButton>}>
        เจ้าของร้านใส่วัตถุดิบและสูตรก่อน แล้วสาขานับของครั้งแรกที่หน้านี้
      </EmptyState></Card>
    );
  }
  return (
    <div className="space-y-5">
      <StatRow>
        <Stat label="ต้องซื้อ" value={num(count("out", "low"))} tone={count("out", "low") > 0 ? "warn" : "default"} hint={`หมดแล้ว ${num(count("out"))}`} />
        <Stat label="ยังไม่เคยนับ" value={num(count("untracked"))} hint="ยังไม่ตัดสต็อกจนกว่าจะนับ" />
        <Stat label="มูลค่าของที่เหลือ" value={thb(toBaht(stockValue(items)))} hint="คิดจากราคาที่รับล่าสุด" />
      </StatRow>
      {!open && error && <ErrorNotice message={error} />}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Input type="search" aria-label="ค้นหาวัตถุดิบ" placeholder="ค้นหาวัตถุดิบ" className="min-w-0 flex-1 basis-56" value={search} onChange={(e) => setSearch(e.target.value)} />
        <Switch label="ปิดขายเมนูให้เองเมื่อของไม่พอ 1 จาน" checked={stock.soldOut} disabled={busy || !stock.canEdit}
          onChange={(on) => void save(on ? "ระบบจะปิดขายให้เมื่อของไม่พอ" : "ระบบจะไม่ปิดขายให้แล้ว", () => stockApi.setSoldOut(branchId, on))} />
      </div>
      <Card><ul className="divide-y divide-stone-100">
        {shown.length === 0 && <li><EmptyState icon="search" title="ไม่พบวัตถุดิบ" /></li>}
        {shown.map((i) => {
          const level = LEVEL[stockLevel(i)];
          const days = daysLeft(i);
          return (
            <li key={i.id} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 px-5 py-3">
              <div className="min-w-0 flex-1 basis-48">
                <p className="font-medium text-stone-900">{i.name}{level && <Badge tone={level.tone} className="ml-2">{level.label}</Badge>}</p>
                <p className="text-sm text-stone-600">
                  {i.onHand === null ? "นับครั้งแรกเพื่อเริ่มตัดสต็อก" : <>เหลือ <span className="font-medium tabular-nums text-stone-900">{amount(i.onHand)}</span> {i.unit}</>}
                  {days !== null && days > 0 && ` · พอประมาณ ${num(days)} วัน`}
                  {i.lowAt !== null && ` · เตือนที่ ${amount(i.lowAt)}`}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {stock.canEdit && (
                  <>
                    <Button size="sm" variant="secondary" aria-label={`รับ ${i.name}`} onClick={() => setOpen({ item: i, what: "receive" })}>รับของ</Button>
                    <Button size="sm" variant="secondary" aria-label={`นับ ${i.name}`} onClick={() => setOpen({ item: i, what: "count" })}>นับ</Button>
                  </>
                )}
                {i.onHand !== null && (
                  <DropdownMenu label={`อื่น ๆ ของ ${i.name}`} trigger={<Icon name="more" size={18} />}
                    triggerClassName="grid size-8 place-items-center rounded-lg text-stone-600 hover:bg-stone-100 pointer-coarse:size-11"
                    items={[
                      ...(stock.canEdit ? [
                        { label: TITLE.waste, icon: "trash" as const, onSelect: () => setOpen({ item: i, what: "waste" }) },
                        { label: TITLE.alert, icon: "bell" as const, onSelect: () => setOpen({ item: i, what: "alert" }) },
                      ] : []),
                      { label: TITLE.history, icon: "clock" as const, onSelect: () => setOpen({ item: i, what: "history" }) },
                    ]} />
                )}
              </div>
            </li>
          );
        })}
      </ul></Card>

      {open && (
        <Dialog open title={`${TITLE[open.what]} · ${open.item.name}`} onClose={close} size={open.what === "history" ? "md" : "sm"}>
          {open.what === "history" ? <MoveList branchId={branchId} item={open.item} />
            : open.what === "alert" ? (
              <AlertForm item={open.item} busy={busy} error={error}
                onSave={(lowAt) => void save("บันทึกจุดเตือนแล้ว", () => stockApi.setAlert(branchId, open.item.id, lowAt)).then(done)} />
            ) : (
              <RecordForm item={open.item} kind={open.what} busy={busy} error={error}
                onSave={(body) => void save("บันทึกแล้ว", () => stockApi.recordStock(branchId, open.item.id, body)).then(done)} />
            )}
        </Dialog>
      )}
    </div>
  );
}
