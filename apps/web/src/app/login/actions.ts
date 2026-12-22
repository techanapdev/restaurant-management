"use server";
import { redirect } from "next/navigation";
import { clearDeviceCookie, readDeviceKey } from "@/lib/pos-device";
import { getDeviceStaff } from "@/modules/pos-access/server/pos-access-service";
import { createClient } from "@/lib/supabase/server";

export async function signIn(_prev: string | null, form: FormData): Promise<string | null> {
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({
    email: String(form.get("email") ?? ""),
    password: String(form.get("password") ?? ""),
  });
  if (error) return "อีเมลหรือรหัสผ่านไม่ถูกต้อง";
  redirect("/");
}

/**
 * Sign out; an invitation page passes `next` to come back to it. On a shared
 * branch device the next person goes straight to the PIN screen.
 */
export async function signOut(form?: FormData) {
  const supabase = await createClient();
  await supabase.auth.signOut({ scope: "local" });
  const next = String(form?.get("next") ?? "");
  if (/^\/invite\/[0-9a-f-]{36}$/.test(next)) redirect(next);
  // A registered device goes to its PIN screen; a revoked one forgets its key.
  if (await readDeviceKey()) {
    if (await getDeviceStaff()) redirect("/pos-login");
    await clearDeviceCookie();
  }
  redirect("/login");
}
