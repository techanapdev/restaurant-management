"use client";
import { BANKNOTES, type Satang } from "@rm/restaurant";
import { Field, Input, PillTabs } from "@/components/ui";
import type { CashCountState, CountMode } from "../hooks/use-cash-count";

const MODES = [
  { value: "notes" as CountMode, label: "นับตามแบงก์" },
  { value: "total" as CountMode, label: "ใส่ยอดรวม" },
];

/** Count the drawer by banknote (฿1000–฿20 plus coins) or as one total. */
export function CashCount({ state, onChange, counted }: {
  state: CashCountState;
  onChange: (next: CashCountState) => void;
  counted: Satang | null;
}) {
  return (
    <div className="space-y-3">
      <PillTabs label="วิธีนับเงิน" options={MODES} value={state.mode} onChange={(mode) => onChange({ ...state, mode })} />
      {state.mode === "total" ? (
        <Field label="เงินสดที่นับได้ (บาท)">
          <Input inputMode="decimal" placeholder="0.00" value={state.total}
            onChange={(e) => onChange({ ...state, total: e.target.value })} />
        </Field>
      ) : (
        <div className="@container">
          <div className="grid grid-cols-2 gap-3 @md:grid-cols-3">
            {BANKNOTES.map((n) => {
              const q = Number(state.notes[n] || 0);
              return (
                <Field key={n} label={`฿${n.toLocaleString("th-TH")}`}
                  hint={q > 0 && Number.isInteger(q) ? `= ฿${(q * n).toLocaleString("th-TH")}` : "ใบ"}>
                  <Input inputMode="numeric" placeholder="0" value={state.notes[n] ?? ""}
                    onChange={(e) => onChange({ ...state, notes: { ...state.notes, [n]: e.target.value } })} />
                </Field>
              );
            })}
            <Field label="เหรียญ (บาท)" hint="ยอดรวมเหรียญ">
              <Input inputMode="decimal" placeholder="0.00" value={state.coins}
                onChange={(e) => onChange({ ...state, coins: e.target.value })} />
            </Field>
          </div>
        </div>
      )}
      {counted === null && (state.total || Object.values(state.notes).some(Boolean) || state.coins) && (
        <p className="text-sm text-red-700">ตัวเลขไม่ถูกต้อง ใส่จำนวนใบเป็นเลขเต็ม และเงินมีทศนิยมได้ 2 ตำแหน่ง</p>
      )}
    </div>
  );
}
