"use server";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { beginSession } from "@/lib/session-life";
import { createClient } from "@/lib/supabase/server";
import { PASSWORD_MAX, PASSWORD_MIN } from "@/modules/access/password-policy";

const Form = z.object({
  token: z.uuid(),
  email: z.email().max(200),
  password: z.string().min(1, "กรอกรหัสผ่าน").max(PASSWORD_MAX, `รหัสผ่านยาวได้ไม่เกิน ${PASSWORD_MAX} ตัว`),
  mode: z.enum(["signin", "signup"]),
  /** Set on a partner-team invitation, which lives at its own address. */
  team: z.literal("1").optional(),
});

/**
 * Sign in, or create an account, with the invited email, then come back to the
 * invitation. Returns a message to show, or redirects.
 */
export async function authForInvite(_prev: string | null, form: FormData): Promise<string | null> {
  const parsed = Form.safeParse(Object.fromEntries(form));
  if (!parsed.success) return parsed.error.issues[0]?.message ?? "ข้อมูลไม่ถูกต้อง";
  const { token, email, password, mode, team } = parsed.data;
  const back = team ? `/invite/partner/${token}` : `/invite/${token}`;
  const supabase = await createClient();

  if (mode === "signin") {
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) return "อีเมลหรือรหัสผ่านไม่ถูกต้อง";
    await beginSession(supabase);
    redirect(back);
  }

  // Only new passwords meet the length rule; existing ones still sign in above.
  if (password.length < PASSWORD_MIN) return `ตั้งรหัสผ่านอย่างน้อย ${PASSWORD_MIN} ตัว ใช้เป็นวลีที่จำง่ายก็ได้`;

  const h = await headers();
  const origin = `${h.get("x-forwarded-proto") ?? "http"}://${h.get("host")}`;
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: { emailRedirectTo: `${origin}${back}` },
  });
  if (error) {
    if (error.code === "user_already_exists") return "อีเมลนี้มีบัญชีแล้ว เลือก “มีบัญชีแล้ว”";
    if (error.code === "weak_password") return `รหัสผ่านนี้ใช้ไม่ได้ ตั้งอย่างน้อย ${PASSWORD_MIN} ตัว และไม่ใช่รหัสที่เดาง่าย`;
    return "สร้างบัญชีไม่สำเร็จ ลองใหม่อีกครั้ง";
  }
  if (!data.session) return "ส่งอีเมลยืนยันแล้ว กดลิงก์ในอีเมลเพื่อกลับมารับคำเชิญ";
  await beginSession(supabase);
  redirect(back);
}
