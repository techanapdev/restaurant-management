"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { PIN_LENGTH } from "@rm/platform/staff";
import { PinPad } from "@/components/pin-pad";
import { Avatar, ErrorNotice } from "@/components/ui";
import { InstallButton } from "@/modules/app-shell/install-button";
import { forgetUser } from "@/modules/offline-cash/lib/offline-store";
import { pinLogin } from "./api-client";
import type { DeviceStaff } from "./schema";

type Person = DeviceStaff["staff"][number];

/** Shared branch device: tap your name, type your PIN. */
export function PosLoginScreen({ device }: { device: DeviceStaff }) {
  const [person, setPerson] = useState<Person | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(forgetUser, []); // the previous person's pages and tables, never unsent cash

  const choose = (p: Person | null) => {
    setPerson(p);
    setAttempt((a) => a + 1);
    setError(null);
  };

  async function submit(pin: string) {
    if (!person || busy) return;
    setBusy(true);
    setError(null);
    try {
      const { next } = await pinLogin(person.userId, pin);
      // Full load so server-rendered pages see the new session.
      window.location.assign(next);
    } catch (err) {
      setAttempt((a) => a + 1);
      setError(err instanceof Error ? err.message : "เข้าสู่ระบบไม่สำเร็จ");
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-3xl flex-col gap-6 p-4 sm:p-8">
      <header className="text-center">
        <p className="text-sm text-stone-500">{device.deviceName}</p>
        <h1 className="text-2xl font-semibold">{device.branchName}</h1>
      </header>

      {person ? (
        <section className="space-y-5">
          <div className="flex flex-col items-center gap-2">
            <Avatar src={person.avatarUrl} name={person.name} size="lg" decorative />
            <p className="text-xl font-medium">{person.name}</p>
            <p className="text-sm text-stone-500">{person.roleName} · ใส่ PIN {PIN_LENGTH} หลัก</p>
          </div>
          {error && <ErrorNotice message={error} />}
          <PinPad key={attempt} length={PIN_LENGTH} onSubmit={submit} disabled={busy} submitLabel={busy ? "กำลังเข้า…" : "เข้าสู่ระบบ"} />
          <p className="text-center text-sm text-stone-500">PIN เดิมสั้นกว่า {PIN_LENGTH} หลัก ให้ผู้จัดการตั้งใหม่</p>
          <button type="button" onClick={() => choose(null)} className="mx-auto block h-12 px-4 text-stone-600 underline">
            ไม่ใช่ฉัน
          </button>
        </section>
      ) : device.staff.length === 0 ? (
        <p className="rounded-xl bg-white p-6 text-center text-stone-600 ring-1 ring-stone-200">
          ยังไม่มีพนักงาน PIN ที่สาขานี้ ผู้จัดการเพิ่มได้ที่หน้า “พนักงาน PIN และเครื่อง”
        </p>
      ) : (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {device.staff.map((p) => (
            <li key={p.userId}>
              <button
                type="button"
                onClick={() => choose(p)}
                className="flex w-full touch-manipulation flex-col items-center gap-2 rounded-2xl bg-white p-4 ring-1 ring-stone-200 active:bg-stone-100"
              >
                <Avatar src={p.avatarUrl} name={p.name} size="lg" decorative />
                <span className="font-medium">{p.name}</span>
                <span className="text-xs text-stone-500">{p.roleName}</span>
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="mt-auto flex flex-col items-center gap-4 text-sm">
        <InstallButton />
        <Link href="/login" className="text-brand-800 underline">เข้าด้วยอีเมล</Link>
      </div>
    </main>
  );
}
