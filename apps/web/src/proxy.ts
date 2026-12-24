import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { parseSessionLife, sessionStep } from "@rm/platform/session";
import { DEVICE_COOKIE } from "@/lib/device-cookie";
import { SESSION_LIFE_COOKIE, sessionLifeCookie } from "@/lib/session-life-cookie";

// Pages anyone may load (/q/ is customer QR ordering, /invite/ an invitation link, /signup self sign-up,
// /book/ public table booking, /order/ ordering ahead, /queue/ the pickup number screen, /r/ rating a meal from a receipt, /liff/ a shop's page inside LINE, /email/ links in news emails, /auth/ the email-confirmation callback). API routes answer 401 themselves.
const PUBLIC_PATHS = ["/login", "/pos-login", "/invite/", "/signup", "/book/", "/order/", "/queue/", "/r/", "/auth/", "/q/", "/privacy/", "/liff/", "/email/", "/sw.js", "/manifest.webmanifest", "/api/", "/.well-known/"];
// The public landing page and what search engines and link previews fetch.
const PUBLIC_EXACT = new Set(["/", "/refund-policy", "/switch", "/menu-template.xlsx", "/status", "/robots.txt", "/offline.html", "/sitemap.xml", "/opengraph-image.png"]);

/**
 * Refreshes the Supabase session cookie and sends signed-out users to /login.
 * `/` is the public landing page; signed-in users go straight to their own home.
 */
export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (toSet) => {
          for (const { name, value } of toSet) request.cookies.set(name, value);
          response = NextResponse.next({ request });
          for (const { name, value, options } of toSet) response.cookies.set(name, value, options);
        },
      },
    },
  );

  let signedIn = !!(await supabase.auth.getClaims()).data?.claims;
  if (signedIn) {
    // Owners and managers stay signed in while they keep using it; counter staff sign in each day.
    const step = sessionStep(parseSessionLife(request.cookies.get(SESSION_LIFE_COOKIE)?.value), Math.floor(Date.now() / 1000));
    if (step.kind === "end") {
      await supabase.auth.signOut({ scope: "local" }); // also clears the cookies on `response`
      response.cookies.delete(SESSION_LIFE_COOKIE);
      signedIn = false;
    } else if (step.kind === "renew") {
      const mark = sessionLifeCookie(step.life);
      response.cookies.set(mark.name, mark.value, mark.options);
    }
  }
  const { pathname } = request.nextUrl;
  if (signedIn && pathname === "/") {
    const url = request.nextUrl.clone();
    url.pathname = "/home";
    return withCookies(NextResponse.redirect(url), response);
  }
  const isPublic = PUBLIC_EXACT.has(pathname) || PUBLIC_PATHS.some((p) => pathname.startsWith(p));
  if (!signedIn && !isPublic) {
    const url = request.nextUrl.clone();
    // A device registered to a branch goes to its PIN screen (which links to /login).
    url.pathname = request.cookies.has(DEVICE_COOKIE) ? "/pos-login" : "/login";
    url.search = "";
    // An AI app asking to be let in: the owner comes back to it after signing in.
    if (pathname === "/oauth/authorize") {
      url.pathname = "/login";
      url.searchParams.set("next", pathname + request.nextUrl.search);
    }
    return withCookies(NextResponse.redirect(url), response);
  }
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)"],
};

/** A redirect must carry any refreshed session cookie, or the next request signs out. */
function withCookies(target: NextResponse, from: NextResponse) {
  for (const cookie of from.cookies.getAll()) target.cookies.set(cookie);
  return target;
}
