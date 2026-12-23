import { slipName, type PrintAlert, type PrintAlertPrinter } from "@rm/restaurant";
import { Button, Dialog } from "@/components/ui";

/** Pick another of the branch's printers for one slip. */
export function OtherPrinterDialog({ item, printers, busy, onPick, onClose }: {
  item: PrintAlert;
  printers: PrintAlertPrinter[];
  busy: boolean;
  onPick: (printer: PrintAlertPrinter) => void;
  onClose: () => void;
}) {
  return (
    <Dialog open sheet size="sm" onClose={onClose} title="พิมพ์ที่เครื่องอื่น"
      description={`${slipName(item.kind)}${item.where ? ` ${item.where}` : ""} หัวใบจะบอกว่ามาจาก ${item.printer}`}>
      <div className="grid gap-2">
        {printers.map((p) => (
          <Button key={p.key} variant="secondary" size="lg" disabled={busy} onClick={() => onPick(p)}>{p.name}</Button>
        ))}
      </div>
    </Dialog>
  );
}
