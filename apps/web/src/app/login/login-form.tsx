"use client";
import { useActionState, useEffect } from "react";
import { Button, ErrorNotice, Field, Input } from "@/components/ui";
import { signIn } from "./actions";

export function LoginForm() {
  const [state, action, pending] = useActionState(signIn, null);
  const done = state !== null && "ok" in state;
  const busy = pending || done;
  // Drop pages cached for the previous user.
  useEffect(() => navigator.serviceWorker?.controller?.postMessage("clear-cache"), []);
  // A full page load, not a client-side redirect: the router remembers where /home led for
  // whoever was signed in before, and would send this person to that shop's page (a 404 for them).
  useEffect(() => {
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- a full load on purpose, see above
    if (done) window.location.assign("/home");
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
