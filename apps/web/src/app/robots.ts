import type { MetadataRoute } from "next";
import { SITE } from "@/lib/site";

/** Only the landing page is for search engines; the app, customer QR and invitations are not. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/home", "/admin", "/setup", "/t/", "/q/", "/order/", "/queue/", "/r/", "/invite/", "/privacy/", "/login", "/pos-login", "/signup/shop", "/auth/", "/api/", "/notifications", "/profile"],
    },
    sitemap: `${SITE.url}/sitemap.xml`,
    host: SITE.url,
  };
}
