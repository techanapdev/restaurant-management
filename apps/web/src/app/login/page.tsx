import Link from "next/link";
import { BrandMark } from "@/components/ui";
import { SITE } from "@/lib/site";
import { LoginForm } from "./login-form";

export default function LoginPage() {
  return (
    <main className="mx-auto w-full max-w-sm px-4 py-12 sm:py-24">
      <Link href="/" className="mb-10 inline-flex items-center gap-2.5 font-semibold text-stone-900"><BrandMark size={30} />{SITE.shortName}</Link>
      <h1 className="mb-6 text-2xl font-semibold">เข้าสู่ระบบ</h1>
      <LoginForm />
      <p className="mt-8 border-t border-stone-200 pt-5 text-sm text-stone-600">
        พนักงานหน้าร้าน?{" "}
        <Link href="/pos-login" className="font-medium text-brand-800 underline underline-offset-2">เข้าด้วย PIN</Link>
      </p>
    </main>
  );
}
