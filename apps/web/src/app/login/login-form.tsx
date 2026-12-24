"use client";
import { useActionState, useEffect } from "react";
import { afterSignIn } from "@rm/platform/oauth";
import { Button, ErrorNotice, Field, Input } from "@/components/ui";
import { forgetUser } from "@/modules/offline-cash/lib/offline-store";
import { signIn } from "./actions";

export function LoginForm() {
  const [state, action, pending] = useActionState(signIn, null);
  const done = state !== null && "ok" in state;
  const busy = pending || done;
  // Drop pages and tables stored for the previous user (never offline cash that is still to be sent).
  useEffect(forgetUser, []);
  // A full page load, not a client-side redirect: the router remembers where /home led for
  // whoever was signed in before, and would send this person to that shop's page (a 404 for them).
  useEffect(() => {
    if (done) window.location.assign(afterSignIn(new URLSearchParams(window.location.search).get("next")));
  }, [done]);
  return (
    <form action={action} className="space-y-4">
      <Field label="อีเมล">
        <Input name="email" type="email" required autoComplete="email" placeholder="you@example.com" />
      </Field>
      <Field label="รหัสผ่าน">
        <Input name="password" type="password" required autoComplete="current-password" />
      </Field>
      {state && "error" in state && <ErrorNotice message={state.error} />}
      <Button type="submit" size="lg" className="w-full" loading={busy}>
        {busy ? "กำลังเข้าสู่ระบบ…" : "เข้าสู่ระบบ"}
      </Button>
    </form>
  );
}
