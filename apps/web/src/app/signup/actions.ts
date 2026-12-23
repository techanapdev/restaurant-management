"use server";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { tooManyMessage } from "@rm/platform/rate-limit";
import { rateLimitWait, requestIp } from "@/lib/api/rate-limit";
import { SITE } from "@/lib/site";
import { beginSession } from "@/lib/session-life";
import { createClient } from "@/lib/supabase/server";
import { fieldErrors, ShopForm, SignupForm, type SignupState } from "@/modules/signup/schema";
import { startTrial } from "@/modules/signup/server/signup-service";

const text = (form: FormData, k: string) => String(form.get(k) ?? "").slice(0, 200);
const typed = (form: FormData): SignupState["values"] => ({
  email: text(form, "email"),
  shopName: text(form, "shopName"),
  businessType: text(form, "businessType"),
  planKey: text(form, "planKey"),
  firstBranchName: text(form, "firstBranchName"),
});

/**
 * Create the account and, when the email needs no confirmation, the trial shop too.
 * With confirmation on, the shop details wait on the account and /signup/shop finishes
 * the job after the owner clicks the link.
 */
export async function signUp(_prev: SignupState, form: FormData): Promise<SignupState> {
  const values = typed(form);
  const wait = await rateLimitWait([{ bucket: "signup_ip", key: requestIp(await headers()) }]);
  if (wait > 0) return { values, error: tooManyMessage(wait) };

  const parsed = SignupForm.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { values, fieldErrors: fieldErrors(parsed.error) };
  const { email, password, ...shop } = parsed.data;

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      emailRedirectTo: `${SITE.url}/auth/callback?next=/signup/shop`,
      data: { signup_shop: { shopName: shop.shopName, businessType: shop.businessType, planKey: shop.planKey } },
    },
  });
  if (error) {
    if (error.code === "user_already_exists" || error.code === "email_exists")
      return { values, fieldErrors: { email: "อีเมลนี้มีบัญชีแล้ว เข้าสู่ระบบแล้วเปิดร้านได้เลย" } };
    if (error.code === "weak_password")
      return { values, fieldErrors: { password: "รหัสผ่านนี้เดาง่ายเกินไป ลองเป็นวลีที่ยาวขึ้น" } };
    if (error.code === "over_email_send_rate_limit") return { values, error: "ส่งอีเมลยืนยันถี่เกินไป รอสักครู่แล้วลองใหม่" };
    console.error(JSON.stringify({ level: "error", event: "signup_failed", code: error.code ?? "unknown" }));
    return { values, error: "สมัครไม่สำเร็จ ลองใหม่อีกครั้ง" };
  }
  if (!data.session) return { sentTo: email };
  await beginSession(supabase, "long");

  const result = await startTrial(supabase, shop);
  // The account exists either way; the shop page lets the owner fix and retry.
  redirect(result.ok ? `/t/${result.tenantId}` : "/signup/shop");
}

/** Finish sign-up after confirming the email: create the trial shop. */
export async function openTrialShop(_prev: SignupState, form: FormData): Promise<SignupState> {
  const values = typed(form);
  const parsed = ShopForm.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { values, fieldErrors: fieldErrors(parsed.error) };
  const supabase = await createClient();
  const result = await startTrial(supabase, parsed.data);
  if (!result.ok) return { values, error: result.message };
  redirect(`/t/${result.tenantId}`);
}
