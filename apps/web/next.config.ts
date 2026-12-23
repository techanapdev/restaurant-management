import type { NextConfig } from "next";
import { securityHeaders } from "./src/lib/security-headers";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  // Workspace packages ship TypeScript source.
  transpilePackages: ["@rm/db", "@rm/platform", "@rm/restaurant"],
  async headers() {
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "http://127.0.0.1:55321";
    const isDev = process.env.NODE_ENV !== "production";
    return [
      { source: "/:path*", headers: securityHeaders(supabaseUrl, isDev) },
      { source: "/t/:tenantId/plan/pay", headers: securityHeaders(supabaseUrl, isDev, { omise: true }) },
      // Later rules win: only these pages may load LINE's SDK.
      { source: "/liff/:path*", headers: securityHeaders(supabaseUrl, isDev, { liff: true }) },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
