import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { internalPath } from "@rm/platform/http";
import { beginSession } from "@/lib/session-life";
import { createClient } from "@/lib/supabase/server";

const OTP_TYPES = new Set<EmailOtpType>(["signup", "email", "invite", "magiclink", "recovery", "email_change"]);

/**
 * Where links in Supabase auth emails land: turns the code (PKCE) or token hash into a
 * session, then goes on to `next`, which must be a path inside this app.
 */
export async function GET(request: NextRequest) {
  const url = request.nextUrl;
  const next = internalPath(url.searchParams.get("next")) ?? "/home";
  const code = url.searchParams.get("code");
  const tokenHash = url.searchParams.get("token_hash");
  const type = url.searchParams.get("type") as EmailOtpType | null;

  const supabase = await createClient();
  let ok = false;
  if (code) {
    ok = !(await supabase.auth.exchangeCodeForSession(code)).error;
  } else if (tokenHash && type && OTP_TYPES.has(type)) {
    ok = !(await supabase.auth.verifyOtp({ type, token_hash: tokenHash })).error;
  }

  if (ok) await beginSession(supabase);

  const target = url.clone();
  target.search = "";
  if (ok) {
    const [path, query] = next.split("?");
    target.pathname = path!;
    if (query) target.search = query;
  } else {
    target.pathname = "/login";
    target.searchParams.set("error", "link");
  }
  return NextResponse.redirect(target);
}
