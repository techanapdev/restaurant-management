/**
 * Security headers for every response, set in next.config.ts.
 *
 * The CSP has no nonce: nonces need every page rendered per request, which
 * rules out Partial Prerendering (see next/dist/docs/app/guides/content-security-policy.md,
 * "Without Nonces"). It still blocks framing, plugins, foreign scripts,
 * <base> hijacking and forms posting off-site.
 *
 * `omise`: the plan payment page loads Omise.js, which sends the card straight to Omise.
 * `liff`: the shop's page inside LINE also loads LINE's SDK and talks to LINE.
 */
export function securityHeaders(supabaseUrl: string, isDev: boolean, { liff = false, omise = false } = {}) {
  const supabase = new URL(supabaseUrl);
  const realtime = `${supabase.protocol === "https:" ? "wss:" : "ws:"}//${supabase.host}`;
  const https = supabase.protocol === "https:";

  const csp = [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}${liff ? " https://static.line-scdn.net" : ""}${omise ? " https://cdn.omise.co" : ""}`,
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
    "frame-ancestors 'none'",
    ...(https ? ["upgrade-insecure-requests"] : []),
  ].join("; ");

  return [
    { key: "Content-Security-Policy", value: csp },
    { key: "X-Frame-Options", value: "DENY" },
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
    ...(https ? [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" }] : []),
  ];
}
