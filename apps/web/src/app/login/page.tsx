import Link from "next/link";
import { Icon } from "@/components/ui";
import { LoginForm } from "./login-form";

export default function LoginPage() {
  return (
    <main className="grid min-h-dvh place-items-center px-4 py-12">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex flex-col items-center text-center">
          <span className="mb-4 grid size-11 place-items-center rounded-xl bg-stone-900 text-white">
            <Icon name="utensils" size={20} />
          </span>
          <h1 className="text-2xl font-semibold tracking-tight">เข้าสู่ระบบ</h1>
          <p className="mt-1 text-sm text-stone-500">เจ้าของร้าน ผู้จัดการ และทีมงาน</p>
        </div>
        <div className="rounded-2xl border border-stone-200 bg-white p-6 shadow-card sm:p-7">
          <LoginForm />
        </div>
        <p className="mt-6 text-center text-sm text-stone-500">
          พนักงานหน้าร้าน?{" "}
          <Link href="/pos-login" className="font-medium text-brand-800 underline-offset-2 hover:underline">เข้าด้วย PIN</Link>
        </p>
      </div>
    </main>
  );
}
