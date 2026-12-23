"use client";
import { useState } from "react";
import { Button, Tabs } from "@/components/ui";
import type { BranchPrinting, Printer, StationPrinterBody } from "../schema";
import { PrinterForm } from "./printer-form";

type Station = BranchPrinting["stations"][number];
type Output = Station["output"];

const OUTPUTS: Array<{ value: Output; label: string }> = [
  { value: "screen", label: "จอครัว" },
  { value: "printer", label: "เครื่องพิมพ์" },
  { value: "both", label: "จอ + พิมพ์" },
];

/** Where one kitchen station's tickets go, and its printer. */
export function StationPrinter({ station, busy, onSave, onTest, children }: {
  station: Station;
  busy: boolean;
  onSave: (body: StationPrinterBody) => void;
  onTest: () => void;
  /** More settings for this printer, shown under its address. */
  children?: React.ReactNode;
}) {
  // Picking a printer output before there is an address only opens the form; saving it saves both.
  const [output, setOutput] = useState<Output>(station.output);
  const save = (o: Output, printer: Printer | null) => onSave({ output: o, printer });
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-medium">{station.name}</p>
        <Tabs<Output> label={`ใบครัวของ ${station.name}`} value={output} options={OUTPUTS}
          onChange={(o) => {
            setOutput(o);
            if (o === "screen" || station.printer) save(o, station.printer);
          }} />
      </div>
      {output !== "screen" && (
        <>
          <PrinterForm key={JSON.stringify(station.printer)} initial={station.printer} busy={busy}
            onSave={(p) => save(output, p)}>
            {station.printer && <Button variant="secondary" disabled={busy} onClick={onTest}>พิมพ์ทดสอบ</Button>}
          </PrinterForm>
          {children}
        </>
      )}
    </div>
  );
}
