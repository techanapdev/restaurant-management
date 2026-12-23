import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Restaurant Management",
    short_name: "ร้านอาหาร",
    description: "POS และระบบจัดการร้านอาหาร",
    start_url: "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#155c37",
    lang: "th",
    icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" }],
  };
}
