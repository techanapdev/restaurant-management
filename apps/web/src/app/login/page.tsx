import Link from "next/link";
import { LoginForm } from "./login-form";

export default function LoginPage() {
  return (
    <main className="mx-auto mt-24 max-w-sm rounded-2xl border border-stone-200 bg-white p-8 shadow-sm">
      <h1 className="text-xl font-semibold">เข้าสู่ระบบ</h1>
      <LoginForm />
      <p className="mt-6 text-center text-sm">
        <Link href="/pos-login" className="text-amber-800 underline">พนักงานร้าน: เข้าด้วย PIN</Link>
      </p>
    </main>
  );
}
