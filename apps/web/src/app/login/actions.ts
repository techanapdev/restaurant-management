"use server";
import { redirect } from "next/navigation";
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

/** Sign out; an invitation page passes `next` to come back to it. */
export async function signOut(form?: FormData) {
  const supabase = await createClient();
  await supabase.auth.signOut();
  const next = String(form?.get("next") ?? "");
  redirect(/^\/invite\/[0-9a-f-]{36}$/.test(next) ? next : "/login");
}
