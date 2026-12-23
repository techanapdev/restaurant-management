import { backupProblem, type PrintKind } from "@rm/restaurant";
import { Field, Select } from "@/components/ui";
import type { BranchPrinting, Printer } from "../schema";

export interface PrinterChoice { key: string; name: string; printer: Printer | null }

/** Every printer slot of the branch: its stations', then the receipt printer. */
export const printerChoices = (data: BranchPrinting): PrinterChoice[] => [
  ...data.stations.map((s) => ({ key: s.id, name: s.name, printer: s.printer })),
  { key: "receipt", name: "ใบเสร็จ", printer: data.receiptPrinter },
];

/** Which printer takes over when this one fails. Saves on change. */
export function BackupSelect({ kind, own, printer, value, choices, busy, onChange }: {
  kind: PrintKind;
  /** This printer's key. */
  own: string;
  printer: Printer;
  value: string | null;
  choices: PrinterChoice[];
  busy: boolean;
  onChange: (backup: string | null) => void;
}) {
  // Printers without an address are left out, unless one is already chosen: then say why it won't work.
  const others = choices.filter((c) => c.key !== own && (c.printer || c.key === value)).map((c) => ({ ...c, problem: backupProblem(kind, printer, c.printer) }));
  const chosen = others.find((c) => c.key === value);
  return (
    <Field label="เครื่องสำรอง" className="mt-3 max-w-sm"
      error={chosen?.problem ? `ใช้ ${chosen.name} สำรองไม่ได้: ${chosen.problem}` : null}
      hint={others.length === 0 ? "ตั้งเครื่องพิมพ์อีกเครื่องก่อน จึงเลือกเป็นเครื่องสำรองได้"
        : "ถ้าเครื่องนี้พิมพ์ไม่ออกราวครึ่งนาที ใบจะไปออกที่เครื่องสำรอง และบอกบนใบว่ามาจากเครื่องไหน"}>
      <Select value={value ?? ""} disabled={busy || others.length === 0} onChange={(e) => onChange(e.target.value || null)}
        options={[{ value: "", label: "ไม่มี" }, ...others.map((c) => ({ value: c.key, label: c.problem ? `${c.name} (${c.problem})` : c.name, disabled: !!c.problem }))]} />
    </Field>
  );
}
