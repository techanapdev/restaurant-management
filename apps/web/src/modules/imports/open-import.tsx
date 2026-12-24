"use client";
import { useEffect, useEffectEvent, useState } from "react";
import { importStage, remaining, type ImportEntity, type SheetChoice } from "@rm/platform/imports";
import { Button, ErrorNotice, Panel, Skeleton, useToast } from "@/components/ui";
import * as importApi from "./api-client";
import type { Branch, FoundSheet, ImportMapping, ShopImport } from "./schema";
import { ChoicesForm } from "./ui/choices-form";
import { Disclosure } from "./ui/disclosure";
import { FilesForm, type Picked } from "./ui/files-form";
import { ImportPreviewView } from "./ui/import-preview";
import { ImportProgress } from "./ui/import-progress";
import { ImportResult } from "./ui/import-result";
import { ImportSteps } from "./ui/import-steps";
import { SOURCE } from "./ui/labels";
import { MatchForm } from "./ui/match-form";

/** The import being worked on: shows the one thing to do next. */
export function OpenImport({ tenantId, item, branches, busy, act, onClose }: {
  tenantId: string;
  item: ShopImport;
  branches: Branch[];
  /** What this tab is doing, if anything. */
  busy: string | null;
  act: (what: string, run: () => Promise<unknown>) => Promise<boolean>;
  onClose: (started: boolean) => void;
}) {
  const [editing, setEditing] = useState<"files" | "match" | null>(null);
  const [current, setCurrent] = useState<ImportEntity | null>(null);
  const toast = useToast();
  const stage = importStage({
    source: item.source, status: item.status, files: item.files, sheets: item.mapping.sheets?.length ?? 0,
    missingBranches: item.preview?.missing.branches?.length ?? 0, asked: item.askedAt !== null,
    approved: item.approved, membersApproved: item.membersApproved, entities: item.entities,
  });
  const shown = editing ?? stage;
  const started = Object.values(item.entities).some((e) => e.status === "applied");
  const elsewhere = item.busy && busy === null;
  const locked = busy !== null || elsewhere;
  const fileLabel = (name: string) => {
    const [file = "", sheet] = name.split("#");
    return (item.files.find((f) => f.name === file)?.label ?? file) + (sheet ? ` › ${sheet}` : "");
  };
  const check = () => importApi.takeImportStep(item.id, { step: "check" });

  async function upload(files: Picked[]) {
    const ok = await act("upload", async () => {
      const saved = [];
      for (const f of files) {
        const path = await importApi.uploadImportFile(tenantId, item.id, f.file, f.type, f.contentType);
        saved.push({ path, name: `${f.slot}.${f.type}`, label: f.file.name.slice(-120) });
      }
      await importApi.saveImportFiles(item.id, { files: saved });
      if (item.source !== "mapped-v1") await check();
    });
    if (ok) setEditing(null);
  }

  async function saveAndCheck(mapping: ImportMapping) {
    if (await act("check", async () => { await importApi.saveImportMapping(item.id, mapping); await check(); })) setEditing(null);
  }

  async function bringIn() {
    for (const entity of remaining(item.entities, item.membersApproved)) {
      setCurrent(entity);
      if (!(await act("apply", () => importApi.takeImportStep(item.id, { step: "apply", entity })))) break;
    }
    setCurrent(null);
  }

  if (!item.mine) {
    return (
      <Panel title="มีงานนำเข้าที่ยังไม่ปิด" description={`${item.by} เริ่มไว้จาก ${SOURCE[item.source].label} ร้านหนึ่งนำเข้าได้ทีละงาน`}
        action={<Button size="sm" variant="secondary" disabled={locked} onClick={() => onClose(false)}>ยกเลิกงานนั้น</Button>}>
        <ImportSteps stage={stage} />
      </Panel>
    );
  }

  return (
    <Panel title={`นำเข้าจาก ${SOURCE[item.source].label}`} description={item.files.map((f) => f.label).join(", ") || undefined}
      action={stage !== "finished" && !started && <Button size="sm" variant="ghost" disabled={locked} onClick={() => onClose(false)}>ยกเลิกงาน</Button>}>
      <div className="mb-6 border-b border-stone-200 pb-4"><ImportSteps stage={editing ?? stage} /></div>
      {elsewhere && <p role="status" className="mb-4 text-sm text-stone-700">กำลังทำงานขั้นก่อนหน้าอยู่ หน้านี้จะอัปเดตเอง</p>}
      {busy && busy !== "apply" && <p role="status" className="mb-4 text-sm text-stone-700">{busy === "upload" ? "กำลังอัปโหลดและอ่านไฟล์…" : busy === "check" ? "กำลังตรวจข้อมูล ไฟล์ใหญ่อาจใช้เวลาสักครู่…" : "กำลังบันทึก…"}</p>}

      {shown === "files" && <FilesForm source={item.source} busy={locked} onUpload={(f) => void upload(f)} onCancel={editing ? () => setEditing(null) : undefined} />}

      {shown === "match" && (
        <Matching item={item} branches={branches} fileLabel={fileLabel} busy={locked}
          onSave={(sheets) => void saveAndCheck({ ...item.mapping, sheets })} onFiles={() => setEditing("files")} />
      )}

      {shown === "choose" && (
        <ChoicesForm missing={item.preview!.missing} mapping={item.mapping} branches={branches} busy={locked} onSave={(m) => void saveAndCheck(m)} />
      )}

      {shown === "check" && (
        <div className="flex flex-wrap gap-2">
          <Button loading={busy === "check"} disabled={locked} onClick={() => void act("check", check)}>ตรวจข้อมูล</Button>
          <ChangeButtons item={item} disabled={locked} onEdit={setEditing} />
        </div>
      )}

      {(shown === "review" || shown === "waiting" || shown === "ready") && (
        <div className="space-y-6">
          <div className="space-y-3 rounded-lg bg-stone-50 p-4">
            <p className="text-sm text-stone-700">
              {shown === "review" && "ดูข้อมูลด้านล่างให้ครบ แล้วส่งให้เจ้าของร้านอนุมัติ ยังไม่มีอะไรเข้าร้าน"}
              {shown === "waiting" && "ส่งให้เจ้าของร้านแล้ว รออนุมัติที่หน้า “ทีมเซตอัป” ของร้าน ถ้าแก้ไฟล์หรือการจับคู่ ต้องขออนุมัติใหม่"}
              {shown === "ready" && (item.membersApproved || !item.entities.members?.rows ? "เจ้าของร้านอนุมัติแล้ว" : "เจ้าของร้านอนุมัติแล้ว แต่ไม่รวมสมาชิก ส่วนสมาชิกจะถูกข้าม")}
            </p>
            <div className="flex flex-wrap gap-2">
              {shown === "review" && (
                <Button loading={busy === "ask"} disabled={locked} onClick={() => void act("ask", () => importApi.askImportApproval(item.id)).then((ok) => ok && toast.success("แจ้งเจ้าของร้านแล้ว"))}>ขออนุมัติจากเจ้าของร้าน</Button>
              )}
              {shown === "ready" && <Button loading={busy === "apply"} disabled={locked} onClick={() => void bringIn()}>นำเข้าร้านเลย</Button>}
              <ChangeButtons item={item} disabled={locked} onEdit={setEditing} />
            </div>
            {busy === "apply" && <ImportProgress entities={item.entities} membersApproved={item.membersApproved} current={current} />}
          </div>
          {shown === "review" && ((item.preview!.missing.payments?.length ?? 0) > 0 || (item.preview!.missing.modifiers?.length ?? 0) > 0) && (
            <Disclosure className="rounded-lg border border-stone-200 px-4" summary={<span className="font-medium text-stone-900">ระบุเพิ่มได้ เพื่อให้ข้อมูลครบขึ้น</span>}>
              <div className="pb-4 pt-2">
                <ChoicesForm missing={item.preview!.missing} mapping={item.mapping} branches={branches} busy={locked} onSave={(m) => void saveAndCheck(m)} />
              </div>
            </Disclosure>
          )}
          <ImportPreviewView item={item} fileLabel={fileLabel} />
        </div>
      )}

      {shown === "importing" && (
        <div className="space-y-4">
          <ImportProgress entities={item.entities} membersApproved={item.membersApproved} current={current} />
          {busy !== "apply" && (
            <>
              <p className="text-sm text-stone-700">ส่วนที่เสร็จแล้วอยู่ในร้านแล้ว กดทำต่อได้ ไม่ซ้ำของเดิม</p>
              <div className="flex flex-wrap gap-2">
                <Button disabled={locked} onClick={() => void bringIn()}>ทำต่อ</Button>
                <Button variant="ghost" disabled={locked} onClick={() => onClose(true)}>หยุดแค่นี้และปิดงาน</Button>
              </div>
            </>
          )}
        </div>
      )}

      {shown === "finished" && (
        <div className="space-y-4">
          <p className="font-medium text-stone-900">นำเข้าเสร็จแล้ว</p>
          <ImportResult {...item} />
          <p className="text-sm text-stone-600">
            ระบบไม่มีปุ่มย้อนการนำเข้า ถ้าข้อมูลผิด ให้แก้ไฟล์แล้วนำเข้าใหม่ แถวเดิมจะถูกแก้ตามไฟล์ ยกเว้นแถวที่ร้านแก้เองแล้ว
          </p>
          <Button loading={busy === "close"} disabled={locked} onClick={() => onClose(true)}>ปิดงานและลบไฟล์</Button>
        </div>
      )}
    </Panel>
  );
}

function ChangeButtons({ item, disabled, onEdit }: { item: ShopImport; disabled: boolean; onEdit: (what: "files" | "match") => void }) {
  return (
    <>
      {item.source === "mapped-v1" && <Button variant="secondary" disabled={disabled} onClick={() => onEdit("match")}>แก้การจับคู่</Button>}
      <Button variant="secondary" disabled={disabled} onClick={() => onEdit("files")}>เปลี่ยนไฟล์</Button>
    </>
  );
}

/** Has the worker look into the files, then lets the person match the columns. */
function Matching({ item, branches, fileLabel, busy, onSave, onFiles }: {
  item: ShopImport;
  branches: Branch[];
  fileLabel: (name: string) => string;
  busy: boolean;
  onSave: (sheets: SheetChoice[]) => void;
  onFiles: () => void;
}) {
  const [found, setFound] = useState<FoundSheet[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const look = useEffectEvent(async () => {
    setError(null);
    try {
      setFound((await importApi.takeImportStep(item.id, { step: "inspect" })).sheets ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "อ่านไฟล์ไม่ได้");
    }
  });
  const [tries, setTries] = useState(0);
  useEffect(() => {
    // Wait a moment: development mounts twice, and one step runs at a time.
    const t = setTimeout(() => void look(), 50);
    return () => clearTimeout(t);
  }, [tries]);

  if (error) {
    return (
      <div className="space-y-3">
        <ErrorNotice message={error} onRetry={() => setTries((n) => n + 1)} />
        <Button variant="secondary" onClick={onFiles}>เปลี่ยนไฟล์</Button>
      </div>
    );
  }
  if (!found) return <div role="status" aria-label="กำลังอ่านไฟล์"><Skeleton className="h-64" /></div>;
  return <MatchForm sheets={found} saved={item.mapping.sheets} branches={branches} fileLabel={fileLabel} busy={busy} onSave={onSave} />;
}
