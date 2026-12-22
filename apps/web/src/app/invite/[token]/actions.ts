"use server";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

const Form = z.object({
  token: z.uuid(),
  email: z.email().max(200),
  password: z.string().min(8, "รหัสผ่านอย่างน้อย 8 ตัว").max(72),
  mode: z.enum(["signin", "signup"]),
});

/**
 * Sign in, or create an account, with the invited email, then come back to the
 * invitation. Returns a message to show, or redirects.
 */
export async function authForInvite(_prev: string | null, form: FormData): Promise<string | null> {
  const parsed = Form.safeParse(Object.fromEntries(form));
  if (!parsed.success) return parsed.error.issues[0]?.message ?? "ข้อมูลไม่ถูกต้อง";
  const { token, email, password, mode } = parsed.data;
  const back = `/invite/${token}`;
  const supabase = await createClient();

  if (mode === "signin") {
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) return "อีเมลหรือรหัสผ่านไม่ถูกต้อง";
    redirect(back);
  }

  const h = await headers();
  const origin = `${h.get("x-forwarded-proto") ?? "http"}://${h.get("host")}`;
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: { emailRedirectTo: `${origin}${back}` },
  });
  if (error) return error.code === "user_already_exists" ? "อีเมลนี้มีบัญชีแล้ว เลือก “มีบัญชีแล้ว”" : "สร้างบัญชีไม่สำเร็จ";
  if (!data.session) return "ส่งอีเมลยืนยันแล้ว กดลิงก์ในอีเมลเพื่อกลับมารับคำเชิญ";
  redirect(back);
}
