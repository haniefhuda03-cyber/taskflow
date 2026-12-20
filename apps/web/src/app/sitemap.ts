import type { MetadataRoute } from "next";
import { guidePaths } from "@/config/guides";
import { publicPath, siteOrigin } from "@/config/seo";

export const dynamic = "force-static";

export default function sitemap(): MetadataRoute.Sitemap {
  return guidePaths.map((path) => ({ url: siteOrigin + publicPath(path) }));
}
