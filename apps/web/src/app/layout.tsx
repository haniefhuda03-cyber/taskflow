import type { Metadata, Viewport } from "next";
import { NuqsAdapter } from "nuqs/adapters/next/app";
import { AppShell } from "@/components/app-shell";
import { MswProvider } from "@/components/msw-provider";
import { publicOnly, siteOrigin, siteSchema } from "@/config/seo";
import "./globals.css";
import "./login.css";
import "@xyflow/react/dist/style.css";
import "./workspace.css";
import "./product.css";
import "./polish.css";
import "./guide.css";
import "./controls.css";

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#0F1218",
};

export const metadata: Metadata = {
  title: "TaskFlow",
  metadataBase: new URL(siteOrigin),
  applicationName: "TaskFlow",
  authors: [{ name: "TaskFlow" }],
  manifest: "/site.webmanifest",
  icons: {
    icon: { url: "/favicon.png", sizes: "96x96", type: "image/png" },
    apple: { url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" },
  },
  robots: { index: false, follow: false },
  referrer: "strict-origin-when-cross-origin",
};

function RootContents({ children }: { children: React.ReactNode }) {
  if (publicOnly) return children;
  return (
    <MswProvider>
      <NuqsAdapter>
        <AppShell>{children}</AppShell>
      </NuqsAdapter>
    </MswProvider>
  );
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-theme="dark">
      <head>
        <link rel="sitemap" type="application/xml" href={siteOrigin + "/sitemap.xml"} />
      </head>
      <body>
        <script type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(siteSchema).replace(/</g, "\\u003c") }}
        />
        <RootContents>{children}</RootContents>
      </body>
    </html>
  );
}
