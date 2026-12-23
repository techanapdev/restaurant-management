"use client";
import { useEffect, useState } from "react";
import { Button, ErrorNotice, Panel, useConfirm, useToast } from "@/components/ui";
import * as printingApi from "./api-client";
import type { BranchPrinting } from "./schema";
import { BackupSelect, printerChoices } from "./ui/backup-select";
import { BridgeSetup } from "./ui/bridge-setup";
import { JobList } from "./ui/job-list";
import { PrinterForm } from "./ui/printer-form";
import { StationPrinter } from "./ui/station-printer";

const REFRESH_MS = 5000;

/** Branch printers: the bridge, each kitchen station's printer, the receipt printer and recent jobs. */
export function PrintersScreen({ branchId, initial }: { branchId: string; initial: BranchPrinting }) {
  const [data, setData] = useState(initial);
  const [now, setNow] = useState(() => Date.now());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const toast = useToast();
  const confirm = useConfirm();

  // Job status and bridge heartbeat change on their own: refresh while the page is open.
  useEffect(() => {
    const t = setInterval(() => {
      if (document.visibilityState !== "visible") return;
      printingApi.getPrinting(branchId).then((d) => { setData(d); setNow(Date.now()); }).catch(() => undefined);
    }, REFRESH_MS);
    return () => clearInterval(t);
  }, [branchId]);

  async function run<T>(action: () => Promise<T>, done?: string): Promise<T | null> {
    setBusy(true);
    setError(null);
    try {
      const result = await action();
      setData(await printingApi.getPrinting(branchId)); // the clock catches up on the next refresh
      if (done) toast.success(done);
      return result;
    } catch (err) {
      setError(err instanceof Error ? err.message : "ทำรายการไม่สำเร็จ");
      return null;
    } finally {
      setBusy(false);
    }
  }
  const choices = printerChoices(data);
  const setBackup = (printer: string, backup: string | null) =>
    void run(() => printingApi.setPrinterBackup(branchId, { printer, backup }), "บันทึกเครื่องสำรองแล้ว");
  const test = (stationId: string | null) => void run(() => printingApi.printTest(branchId, stationId), "ส่งหน้าทดสอบแล้ว");

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {error && <div className="lg:col-span-2"><ErrorNotice message={error} /></div>}
      <Panel title="ตัวเชื่อมเครื่องพิมพ์" className="lg:col-span-2">
        <BridgeSetup bridges={data.bridges} now={now} busy={busy}
          onAdd={async (name) => (await run(() => printingApi.addBridge(branchId, name)))?.token ?? null}
          onRevoke={async (b) => {
            const ok = await confirm({
              title: `ยกเลิกตัวเชื่อม ${b.name}?`,
              description: "เครื่องพิมพ์ในร้านจะไม่ได้รับใบครัวผ่านตัวเชื่อมนี้อีก ต้องตั้งค่าใหม่ถ้าจะใช้",
              confirmLabel: "ยกเลิกตัวเชื่อม",
              tone: "danger",
            });
            if (ok) void run(() => printingApi.revokeBridge(b.id), `ยกเลิก ${b.name} แล้ว`);
          }} />
      </Panel>

      <Panel title="ใบครัว (แต่ละสถานี)">
        <div className="space-y-5">
          {data.stations.map((s) => (
            <StationPrinter key={s.id} station={s} busy={busy}
              onSave={(body) => void run(() => printingApi.setStationPrinter(s.id, body), "บันทึกแล้ว")}
              onTest={() => test(s.id)}>
              {s.printer && (
                <BackupSelect kind="kitchen" own={s.id} printer={s.printer} value={s.backup} choices={choices} busy={busy}
                  onChange={(backup) => setBackup(s.id, backup)} />
              )}
            </StationPrinter>
          ))}
        </div>
      </Panel>

      <Panel title="ใบเสร็จ">
        <p className="mb-3 text-sm text-stone-600">
          ไม่ตั้งไว้ = พิมพ์จากเครื่องของแคชเชียร์ผ่านเบราว์เซอร์เหมือนเดิม ใบกำกับภาษีเต็มรูปพิมพ์ที่เครื่องนี้ด้วย (ใช้ 80 มม.)
        </p>
        <PrinterForm key={JSON.stringify(data.receiptPrinter)} initial={data.receiptPrinter} busy={busy}
          onSave={(p) => void run(() => printingApi.setReceiptPrinter(branchId, p), "บันทึกแล้ว")}>
          {data.receiptPrinter && (
            <>
              <Button variant="secondary" disabled={busy} onClick={() => test(null)}>พิมพ์ทดสอบ</Button>
              <Button variant="ghost" disabled={busy}
                onClick={() => void run(() => printingApi.setReceiptPrinter(branchId, null), "เลิกใช้เครื่องพิมพ์ใบเสร็จแล้ว")}>
                เลิกใช้
              </Button>
            </>
          )}
        </PrinterForm>
        {data.receiptPrinter && (
          <BackupSelect kind="receipt" own="receipt" printer={data.receiptPrinter} value={data.receiptBackup} choices={choices} busy={busy}
            onChange={(backup) => setBackup("receipt", backup)} />
        )}
      </Panel>

      <Panel title="งานพิมพ์ล่าสุด" className="lg:col-span-2">
        <JobList jobs={data.jobs} busy={busy} now={now}
          onReprint={async (j) => {
            const again = j.status === "done";
            if (again && !(await confirm({
              title: "พิมพ์ใบนี้อีกใบ?",
              description: "ใบนี้พิมพ์ออกแล้ว ถ้าเป็นใบครัวจะมีคำว่า “อาจซ้ำ” บนหัวใบ",
              confirmLabel: "พิมพ์อีกใบ",
            }))) return;
            void run(() => printingApi.reprintJob(j.id, again), "ส่งพิมพ์ใหม่แล้ว");
          }} />
      </Panel>
    </div>
  );
}
