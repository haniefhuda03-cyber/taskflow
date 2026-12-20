import type { Metadata } from "next";
import { guides, type GuidePath } from "./guides";

// Static metadata must use the production origin even when a preview is built.
const vercel = process.env.VERCEL === "1";
const netlify = process.env.NETLIFY === "true";
const hosted = vercel || netlify;
export const isPreview = (vercel && process.env.VERCEL_ENV !== "production") ||
  (netlify && process.env.CONTEXT !== "production");

export const publicOnly = process.env.TASKFLOW_PUBLIC_ONLY === "true" ||
  (hosted && !process.env.TASKFLOW_API_INTERNAL && process.env.NEXT_PUBLIC_API_MODE !== "live");

function origin() {
  const production = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  const raw = process.env.TASKFLOW_SITE_URL ||
    (production && "https://" + production) ||
    (netlify && process.env.URL) ||
    (!hosted && "http://localhost:3000");
  if (!raw) throw Error("Set TASKFLOW_SITE_URL to your public HTTPS origin.");
  const url = new URL(raw);
  const local = !hosted && ["localhost","127.0.0.1","[::1]"].includes(url.hostname);
  if ((url.protocol !== "https:" && !(local && url.protocol === "http:")) ||
      url.username || url.password || url.pathname !== "/" || url.search || url.hash) {
    throw Error("Invalid TASKFLOW_SITE_URL. Use an HTTPS origin without a path or credentials.");
  }
  return url.origin;
}
export const siteOrigin = origin();
export const siteImage = siteOrigin + "/team-at-work.jpg";
export const imageAlt = "Teammates discussing a project around a table with laptops";
export const publicRobots = isPreview ? "noindex, nofollow" :
  "index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1";

// In the standalone site the guides already occupy the application paths.
export function publicPath(path: GuidePath) {
  return publicOnly || path === "/" ? path : "/guides" + path;
}

export function pageMetadata(path: GuidePath, guide = false): Metadata {
  const { title, description } = guides[path];
  const url = siteOrigin + (guide ? publicPath(path) : path);
  const robots = publicOnly || guide || path === "/" ? publicRobots : "noindex, nofollow";
  return {
    title, description,
    verification: path === "/" && !isPreview && siteOrigin === "https://taskflow-id.netlify.app"
      ? { google: "cXs_QFBTvKQjOBf6Oar16-fZKHJMKHyY-PCUAFdYgnY" }
      : undefined,
    robots,
    other: { googlebot: robots, bingbot: robots, PerplexityBot: robots },
    alternates: { canonical: url },
    openGraph: {
      type: "website", siteName: "TaskFlow", locale: "en_US",
      title, description, url,
      images: [{url: siteImage, width: 1080, height: 900, type: "image/jpeg", alt: imageAlt}],
    },
    twitter: {
      card: "summary_large_image", title, description,
      images: [{url: siteImage, alt: imageAlt}],
    },
  };
}

export const siteSchema = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "WebSite", "@id": siteOrigin + "/#website",
      name: "TaskFlow", url: siteOrigin + "/", inLanguage: "en",
      description: guides["/"].description,
      about: { "@id": siteOrigin + "/#app" },
    },
    {
      "@type": "WebApplication", "@id": siteOrigin + "/#app",
      name: "TaskFlow", url: siteOrigin + "/", inLanguage: "en",
      description: guides["/"].description, applicationCategory: "BusinessApplication",
      operatingSystem: "Any", browserRequirements: "Requires JavaScript",
      author: { "@type": "Organization", name: "TaskFlow" },
      image: siteImage, logo: siteOrigin + "/taskflow-512.png",
      featureList: ["Private task lists", "Scrum boards", "Daily logbooks", "Deadline reminders", "Workspace roles"],
    },
  ],
};
