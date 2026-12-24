"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { PIN_LENGTH, PIN_PROBLEM_TH, pinProblem } from "@rm/platform/staff";
import { Badge, Button, EmptyState, ErrorNotice, Panel, useConfirm, useToast } from "@/components/ui";
import { date } from "@/lib/format";
import { InstallButton } from "@/modules/app-shell/install-button";
import * as posAccessApi from "./api-client";
import type { BranchPosAccess, PinStaff } from "./schema";
import { AddPinStaffForm } from "./ui/add-pin-staff-form";
import { PinInput } from "./ui/pin-input";

/** Branch manager: which devices may show the PIN screen, and who can sign in on them. */
export function PosAccessScreen({ branchId, access }: { branchId: string; access: BranchPosAccess }) {
  const router = useRouter();
  const confirm = useConfirm();
  const toast = useToast();
  const [error, setError] = useState<string | null>(null);
  const [deviceName, setDeviceName] = useState("iPad หน้าร้าน");
  const [resetting, setResetting] = useState<string | null>(null);
  const [newPin, setNewPin] = useState("");

  /** Runs an action and refreshes the page; true when it worked. */
  const run = async (action: () => Promise<unknown>) => {
    setError(null);
    try {
      await action();
      router.refresh();
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : "ทำรายการไม่สำเร็จ");
      return false;
    }
  };
  const revoke = async (d: { id: string; name: string }) => {
    const ok = await confirm({
      title: `ยกเลิกเครื่อง ${d.name}?`,
      description: "พนักงานจะเข้าด้วย PIN บนเครื่องนี้ไม่ได้อีก ต้องลงทะเบียนใหม่ถ้าจะใช้",
      confirmLabel: "ยกเลิกเครื่อง",
      tone: "danger",
    });
    if (ok && (await run(() => posAccessApi.revokeDevice(d.id)))) toast.success(`ยกเลิก ${d.name} แล้ว`);
  };

  const remove = async (s: PinStaff) => {
    const ok = await confirm({
      title: `ลบ ${s.name} ออกจากสาขา?`,
      description: "PIN ของพนักงานคนนี้จะใช้ไม่ได้อีก",
      confirmLabel: "ลบพนักงาน",
      tone: "danger",
    });
    if (ok && (await run(() => posAccessApi.removePinStaff(s.userId)))) toast.success(`ลบ ${s.name} แล้ว`);
  };

  return (
    <div className="space-y-4">
      {error && <ErrorNotice message={error} />}

      <Panel title="เครื่องที่ลงทะเบียน">
        <p className="mb-3 text-sm text-stone-600">
          พนักงานเข้าด้วย PIN ได้เฉพาะเครื่องที่ลงทะเบียนไว้ เปิดหน้านี้บนเครื่องนั้นแล้วกดลงทะเบียน
        </p>
        <ul className="divide-y divide-stone-100">
          {access.devices.map((d) => (
            <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <div>
                <p className="font-medium">
                  {d.name} {d.id === access.thisDeviceId && <Badge tone="success">เครื่องนี้</Badge>}
                </p>
                <p className="text-xs text-stone-500">
                  ลงทะเบียน {date(d.createdAt)}{d.lastSeenAt ? ` · ใช้ล่าสุด ${date(d.lastSeenAt)}` : ""}
                </p>
              </div>
              <Button size="sm" variant="ghost" className="text-red-700!"
                onClick={() => void revoke(d)}>
                ยกเลิกเครื่อง
              </Button>
            </li>
          ))}
        </ul>
        {!access.thisDeviceId && (
          <InstallButton className="mt-3 flex flex-wrap items-center gap-3 text-sm text-stone-600"
            hint="ติดตั้งแอปก่อน แล้วลงทะเบียนเครื่องจากในแอป" />
        )}
        {!access.thisDeviceId && (
          <form className="mt-3 flex flex-wrap items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void run(() => posAccessApi.registerThisDevice(branchId, deviceName));
            }}>
            <label className="text-sm text-stone-600">ชื่อเครื่อง
              <input required maxLength={60} value={deviceName} onChange={(e) => setDeviceName(e.target.value)}
                className="mt-1 block h-11 w-56 rounded-lg border border-stone-300 px-3" />
            </label>
            <Button type="submit" className="h-11">ลงทะเบียนเครื่องนี้</Button>
          </form>
        )}
      </Panel>

      <Panel title="พนักงานที่เข้าด้วย PIN">
        {access.staff.length === 0 ? (
          <EmptyState title="ยังไม่มีพนักงาน PIN">พนักงานไม่ต้องมีอีเมล ใช้ PIN 6 หลักที่คุณตั้งให้</EmptyState>
        ) : (
          <ul className="mb-4 divide-y divide-stone-100">
            {access.staff.map((s) => (
              <li key={s.userId} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <p>
                  <span className="font-medium">{s.name}</span> <span className="text-sm text-stone-500">{s.roleName}</span>{" "}
                  {s.locked && <Badge tone="danger">ล็อกชั่วคราว</Badge>}
                </p>
                {resetting === s.userId ? (
                  <form className="flex items-center gap-2"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const problem = pinProblem(newPin);
                      if (problem) return setError(PIN_PROBLEM_TH[problem]);
                      void run(() => posAccessApi.resetPin(s.userId, newPin)).then((ok) => ok && setResetting(null)); }}>
                    <PinInput aria-label={`PIN ใหม่ของ ${s.name}`} placeholder={`${PIN_LENGTH} หลัก`} autoFocus value={newPin} onChange={setNewPin}
                      className="h-10 w-28 rounded-lg border border-stone-300 px-3 tracking-widest" />
                    <Button size="sm" type="submit" disabled={newPin.length !== PIN_LENGTH}>บันทึก</Button>
                    <Button size="sm" variant="ghost" onClick={() => setResetting(null)}>ยกเลิก</Button>
                  </form>
                ) : (
                  <div className="flex gap-1">
                    <Button size="sm" variant="secondary" onClick={() => { setResetting(s.userId); setNewPin(""); }}>ตั้ง PIN ใหม่</Button>
                    <Button size="sm" variant="ghost" className="text-red-700!" onClick={() => void remove(s)}>ลบ</Button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
        <AddPinStaffForm onAdd={(body) => posAccessApi.addPinStaff(branchId, body).then(() => router.refresh())} />
      </Panel>
    </div>
  );
}
