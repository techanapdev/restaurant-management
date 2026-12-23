"use client";
import { useActionState, useState } from "react";
import { authForInvite } from "@/app/invite/[token]/actions";
import { Button } from "@/components/ui";
import { PASSWORD_MAX, PASSWORD_MIN } from "../password-policy";

/** Sign in or create an account with the invited email (the email is fixed). */
export function InviteAuthForm({ token, email, team = false }: {
  token: string;
  email: string;
  /** An invitation to a partner's team rather than to a shop. */
  team?: boolean;
}) {
  const [mode, setMode] = useState<"signup" | "signin">("signup");
  const [message, action, pending] = useActionState(authForInvite, null);
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="token" value={token} />
      <input type="hidden" name="mode" value={mode} />
      {team && <input type="hidden" name="team" value="1" />}
      <div role="tablist" className="flex gap-2 text-sm">
        {(["signup", "signin"] as const).map((m) => (
          <button key={m} type="button" role="tab" aria-selected={mode === m} onClick={() => setMode(m)}
            className={mode === m ? "rounded-lg bg-stone-900 px-3 py-1 text-white" : "rounded-lg px-3 py-1 text-stone-600 hover:bg-stone-100"}>
            {m === "signup" ? "สร้างบัญชีใหม่" : "มีบัญชีแล้ว"}
          </button>
        ))}
      </div>
      <label className="block text-sm text-stone-600">
        อีเมล
        <input name="email" type="email" value={email} readOnly
          className="mt-1 h-11 w-full rounded-lg border border-stone-200 bg-stone-50 px-3 text-stone-700" />
      </label>
      <label className="block text-sm text-stone-600">
        {mode === "signup" ? `ตั้งรหัสผ่าน (อย่างน้อย ${PASSWORD_MIN} ตัว)` : "รหัสผ่าน"}
        <input name="password" type="password" required minLength={mode === "signup" ? PASSWORD_MIN : undefined} maxLength={PASSWORD_MAX}
          autoComplete={mode === "signup" ? "new-password" : "current-password"}
          className="mt-1 h-11 w-full rounded-lg border border-stone-300 px-3" />
      </label>
      {message && <p role="status" className="text-sm text-stone-700">{message}</p>}
      <Button type="submit" disabled={pending} className="w-full">
        {pending ? "กำลังดำเนินการ…" : mode === "signup" ? "สร้างบัญชีและไปต่อ" : "เข้าสู่ระบบและไปต่อ"}
      </Button>
    </form>
  );
}
