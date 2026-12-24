import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { Skeleton } from "@/components/ui";
import { AppRuntime } from "@/modules/app-shell/app-runtime";
import { PosLoginScreen } from "@/modules/pos-access/pos-login-screen";
import { getDeviceStaff } from "@/modules/pos-access/server/pos-access-service";

export const metadata: Metadata = { title: "เข้าด้วย PIN" };

export default function PosLoginPage() {
  return (
    <>
      <Suspense fallback={<Skeleton className="m-6 h-[70vh]" />}>
        <DeviceLogin />
      </Suspense>
      <AppRuntime />
    </>
  );
}

async function DeviceLogin() {
  const device = await getDeviceStaff();
  if (!device) {
    return (
      <main className="mx-auto mt-24 max-w-md space-y-3 rounded-2xl bg-white p-8 text-center ring-1 ring-stone-200">
        <h1 className="text-xl font-semibold">เครื่องนี้ยังไม่ได้ลงทะเบียน</h1>
        <p className="text-stone-600">
          ให้ผู้จัดการสาขาเข้าระบบบนเครื่องนี้ แล้วกด “ลงทะเบียนเครื่องนี้” ที่หน้า พนักงาน PIN และเครื่อง
        </p>
        <Link href="/login" className="inline-block text-brand-800 underline">เข้าด้วยอีเมล</Link>
      </main>
    );
  }
  return <PosLoginScreen device={device} />;
}
