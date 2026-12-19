import type { MetadataRoute } from "next";
import { siteOrigin } from "@/config/seo";

export const dynamic = "force-static";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: ["Googlebot", "bingbot", "PerplexityBot", "*"],
      allow: "/",
      disallow: ["/api/", "/health/", "/*?*token=", "/*?*code="],
    },
    sitemap: siteOrigin + "/sitemap.xml",
  };
}
