import { LoginForm } from "./login-form";

export default function LoginPage() {
  return (
    <main className="mx-auto mt-24 max-w-sm rounded-2xl border border-stone-200 bg-white p-8 shadow-sm">
      <h1 className="text-xl font-semibold">เข้าสู่ระบบ</h1>
      <LoginForm />
    </main>
  );
}
