"use client";
import { useState } from "react";
import { EmptyState, ErrorNotice, Panel, useConfirm, useToast } from "@/components/ui";
import { useLiveQuery } from "@/hooks/use-live-query";
import * as importApi from "./api-client";
import type { ShopImports } from "./schema";
import { ImportHistory } from "./ui/import-history";
import { StartForm } from "./ui/start-form";
import { OpenImport } from "./open-import";

/** The setup team's page for moving one shop's data from its previous POS. */
export function ImportScreen({ tenantId, initial }: { tenantId: string; initial: ShopImports }) {
  // Polling notices the owner's approval, and work going on in another tab.
  const query = useLiveQuery(`imports:${tenantId}`, (signal) => importApi.fetchImports(tenantId, signal), null, 15_000);
  const data = query.data ?? initial;
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const confirm = useConfirm();
  const toast = useToast();

  /** Do one thing, then show where that left the import. Resolves false when it did not work. */
  async function act(what: string, run: () => Promise<unknown>): Promise<boolean> {
    setBusy(what);
    setError(null);
    let ok = true;
    try {
      await run();
    } catch (err) {
      ok = false;
      setError(err instanceof Error ? err.message : "ทำรายการไม่สำเร็จ");
    }
    try {
      query.setData(await importApi.fetchImports(tenantId));
    } catch {
      query.reload();
    }
    setBusy(null);
    return ok;
  }

  const open = data.imports.find((i) => i.status === "draft" || i.status === "checked");
  const past = data.imports.filter((i) => i !== open);

  async function close(started: boolean) {
    if (!open) return;
    const sure = started || (await confirm({
      title: "ยกเลิกงานนำเข้านี้?", description: "ไฟล์ที่อัปโหลดจะถูกลบ ข้อมูลในร้านไม่เปลี่ยน", confirmLabel: "ยกเลิกงาน", cancelLabel: "ทำต่อ", tone: "danger",
    }));
    if (sure && await act("close", () => importApi.closeImport(open.id))) toast.success(started ? "ปิดงานแล้ว ลบไฟล์ที่อัปโหลดแล้ว" : "ยกเลิกงานแล้ว");
  }

  return (
    <div className="space-y-6">
      {(error ?? query.error) && <ErrorNotice message={(error ?? query.error)!} />}
      {open ? (
        <OpenImport key={open.id} tenantId={tenantId} item={open} branches={data.branches} busy={busy} act={act} onClose={(started) => void close(started)} />
      ) : (
        <Panel title="นำเข้าข้อมูลชุดใหม่" description="ยังไม่มีอะไรเข้าร้านจนกว่าเจ้าของร้านจะอนุมัติ นำเข้าไฟล์เดิมซ้ำได้ ข้อมูลไม่ซ้ำ">
          <StartForm busy={busy !== null} onStart={(source) => void act("start", () => importApi.openImport(tenantId, { source }))} />
        </Panel>
      )}
      {(past.length > 0 || !open) && (
        <Panel title="งานที่ผ่านมา">
          {past.length === 0 ? <EmptyState icon="clock" title="ยังไม่เคยนำเข้า" /> : <ImportHistory imports={past} />}
        </Panel>
      )}
    </div>
  );
}
