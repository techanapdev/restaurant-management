import type { MetadataRoute } from "next";
import { cacheLife } from "next/cache";
import { SITE } from "@/lib/site";

/** The one public page worth indexing. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  "use cache";
  cacheLife("days");
  return [
    { url: `${SITE.url}/`, changeFrequency: "monthly", priority: 1 },
    { url: `${SITE.url}/signup`, changeFrequency: "monthly", priority: 0.8 },
  ];
}
