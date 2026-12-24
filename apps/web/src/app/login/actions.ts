"use server";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { afterSignIn } from "@rm/platform/oauth";
import { emailKey, tooManyMessage } from "@rm/platform/rate-limit";
import { rateLimitWait, requestIp } from "@/lib/api/rate-limit";
import { clearDeviceCookie, readDeviceKey } from "@/lib/pos-device";
import { getDeviceStaff } from "@/modules/pos-access/server/pos-access-service";
import { beginSession, endSession } from "@/lib/session-life";
import { createClient } from "@/lib/supabase/server";

export type SignInState = { error: string } | { ok: true } | null;

/** On success the form itself loads /home: see LoginForm. */
export async function signIn(_prev: SignInState, form: FormData): Promise<SignInState> {
  const email = String(form.get("email") ?? "");
  // 10 tries a minute from one IP, 5 for one email (whichever IP they come from).
  const wait = await rateLimitWait([
    { bucket: "login_ip", key: requestIp(await headers()) },
    { bucket: "login_email", key: emailKey(email) },
  ]);
  if (wait > 0) return { error: tooManyMessage(wait) };
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({
    email,
    password: String(form.get("password") ?? ""),
  });
  if (error) return { error: "อีเมลหรือรหัสผ่านไม่ถูกต้อง" };
  await beginSession(supabase);
  return { ok: true };
}

/**
 * Sign out; an invitation page passes `next` to come back to it. On a shared
 * branch device the next person goes straight to the PIN screen.
 */
export async function signOut(form?: FormData) {
  const supabase = await createClient();
  await supabase.auth.signOut({ scope: "local" });
  await endSession();
  const next = String(form?.get("next") ?? "");
  if (/^\/invite\/(partner\/)?[0-9a-f-]{36}$/.test(next)) redirect(next);
  if (afterSignIn(next) !== "/home") redirect(`/login?next=${encodeURIComponent(next)}`);
  // A registered device goes to its PIN screen; a revoked one forgets its key.
  if (await readDeviceKey()) {
    if (await getDeviceStaff()) redirect("/pos-login");
    await clearDeviceCookie();
  }
  redirect("/login");
}
