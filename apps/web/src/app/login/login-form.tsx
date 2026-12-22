"use client";
import { useActionState, useEffect } from "react";
import { signIn } from "./actions";

export function LoginForm() {
  const [error, action, pending] = useActionState(signIn, null);
  // Drop pages cached for the previous user.
  useEffect(() => navigator.serviceWorker?.controller?.postMessage("clear-cache"), []);
  return (
    <form action={action} className="mt-6 space-y-4">
      <label className="block">
        <span className="text-sm text-stone-600">อีเมล</span>
        <input name="email" type="email" required autoComplete="email"
          className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2" />
      </label>
      <label className="block">
        <span className="text-sm text-stone-600">รหัสผ่าน</span>
        <input name="password" type="password" required autoComplete="current-password"
          className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2" />
      </label>
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      <button disabled={pending}
        className="w-full rounded-lg bg-amber-700 px-4 py-2 font-medium text-white disabled:opacity-60">
        {pending ? "กำลังเข้าสู่ระบบ…" : "เข้าสู่ระบบ"}
      </button>
    </form>
  );
}
