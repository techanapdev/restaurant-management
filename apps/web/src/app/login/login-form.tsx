"use client";
import { useActionState, useEffect } from "react";
import { Button, ErrorNotice, Field, Input } from "@/components/ui";
import { signIn } from "./actions";

export function LoginForm() {
  const [error, action, pending] = useActionState(signIn, null);
  // Drop pages cached for the previous user.
  useEffect(() => navigator.serviceWorker?.controller?.postMessage("clear-cache"), []);
  return (
    <form action={action} className="space-y-4">
      <Field label="อีเมล">
        <Input name="email" type="email" required autoComplete="email" placeholder="you@example.com" />
      </Field>
      <Field label="รหัสผ่าน">
        <Input name="password" type="password" required autoComplete="current-password" />
      </Field>
      {error && <ErrorNotice message={error} />}
      <Button type="submit" size="lg" className="w-full" loading={pending}>
        {pending ? "กำลังเข้าสู่ระบบ…" : "เข้าสู่ระบบ"}
      </Button>
    </form>
  );
}
