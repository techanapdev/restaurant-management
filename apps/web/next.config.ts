import type { NextConfig } from "next";
import { apiBase } from "../../packages/platform/src/http/index";
import { securityHeaders } from "./src/lib/security-headers";

// Tells open screens that a newer version is out. Set once: build workers inherit it.
process.env.RM_BUILD ??= process.env.VERCEL_GIT_COMMIT_SHA ?? Date.now().toString(36);

const nextConfig: NextConfig = {
  // `pnpm preview` serves its own folder, so a build never replaces files under a running server.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  env: { NEXT_PUBLIC_BUILD: process.env.RM_BUILD },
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
      { source: "/t/:tenantId/b/:branchId/customer-view/:page", headers: securityHeaders(supabaseUrl, isDev, { framed: true }) },
      // Later rules win: only these pages may load LINE's SDK.
      { source: "/liff/:path*", headers: securityHeaders(supabaseUrl, isDev, { liff: apiBase("https://static.line-scdn.net", process.env.NEXT_PUBLIC_LINE_MOCK_URL) }) },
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
