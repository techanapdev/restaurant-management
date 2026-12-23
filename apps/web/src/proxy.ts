import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

// Pages anyone may load (/q/ is customer QR ordering, /invite/ an invitation link, /signup self sign-up,
// /book/ public table booking, /liff/ a shop's page inside LINE, /auth/ the email-confirmation callback). API routes answer 401 themselves.
const PUBLIC_PATHS = ["/login", "/pos-login", "/invite/", "/signup", "/book/", "/auth/", "/q/", "/privacy/", "/liff/", "/sw.js", "/manifest.webmanifest", "/api/"];
// The public landing page and what search engines and link previews fetch.
const PUBLIC_EXACT = new Set(["/", "/refund-policy", "/robots.txt", "/sitemap.xml", "/opengraph-image.png"]);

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

  const { data } = await supabase.auth.getClaims();
  const { pathname } = request.nextUrl;
  if (data?.claims && pathname === "/") {
    const url = request.nextUrl.clone();
    url.pathname = "/home";
    return withCookies(NextResponse.redirect(url), response);
  }
  const isPublic = PUBLIC_EXACT.has(pathname) || PUBLIC_PATHS.some((p) => pathname.startsWith(p));
  if (!data?.claims && !isPublic) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    return NextResponse.redirect(url);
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
