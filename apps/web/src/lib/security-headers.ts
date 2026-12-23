/**
 * Security headers for every response, set in next.config.ts.
 *
 * The CSP has no nonce: nonces need every page rendered per request, which
 * rules out Partial Prerendering (see next/dist/docs/app/guides/content-security-policy.md,
 * "Without Nonces"). It still blocks framing, plugins, foreign scripts,
 * <base> hijacking and forms posting off-site.
 *
 * The camera is allowed for our own pages (staff scan a member's QR); the browser still asks
 * first. A page keeps the policy it was loaded with, so allowing only checkout would not work.
 * Pages that load someone else's script don't get it.
 *
 * `omise`: the plan payment page loads Omise.js, which sends the card straight to Omise.
 * `liff`: where the shop's page inside LINE loads LINE's SDK from; that page also talks to LINE.
 */
export function securityHeaders(supabaseUrl: string, isDev: boolean, { liff, omise = false, framed = false }: { liff?: string; omise?: boolean; /** Our own pages may show it in a frame. */ framed?: boolean } = {}) {
  const supabase = new URL(supabaseUrl);
  const realtime = `${supabase.protocol === "https:" ? "wss:" : "ws:"}//${supabase.host}`;
  const https = supabase.protocol === "https:";

  const csp = [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}${liff ? ` ${liff}` : ""}${omise ? " https://cdn.omise.co" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    // Menu photos and avatars come from Supabase Storage; members' LINE pictures from LINE's CDN.
    `img-src 'self' blob: data: ${supabase.origin} https://*.line-scdn.net${omise ? " https://*.omise.co" : ""}`,
    "font-src 'self'",
    `connect-src 'self' ${supabase.origin} ${realtime}${liff ? " https://*.line.me https://*.line-scdn.net" : ""}${omise ? " https://*.omise.co" : ""}`,
    "worker-src 'self'",
    `frame-src 'self'${omise ? " https://*.omise.co" : ""}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    `frame-ancestors ${framed ? "'self'" : "'none'"}`,
    ...(https ? ["upgrade-insecure-requests"] : []),
  ].join("; ");

  return [
    { key: "Content-Security-Policy", value: csp },
    { key: "X-Frame-Options", value: framed ? "SAMEORIGIN" : "DENY" },
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    { key: "Permissions-Policy", value: `camera=(${liff || omise ? "" : "self"}), microphone=(), geolocation=(), payment=()` },
    ...(https ? [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" }] : []),
  ];
}
