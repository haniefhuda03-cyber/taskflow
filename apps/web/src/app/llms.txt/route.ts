import { guidePaths, guides } from "@/config/guides";
import { publicPath, siteOrigin } from "@/config/seo";

export const dynamic = "force-static";

export function GET() {
  const lines = [
    "# TaskFlow", "", "> " + guides["/"].description, "",
    "These public guides describe the product. Personal records, workspace content and account details require authorized access.",
    "", "## Guides", "",
    ...guidePaths.map((path) => {
      const page = guides[path];
      return "- [" + page.label + "](" + siteOrigin + publicPath(path) + "): " + page.description;
    }),
    "", "## Related files", "", "- [Sitemap](" + siteOrigin + "/sitemap.xml)", "",
  ];
  return new Response(lines.join("\n"), {headers: {"Content-Type": "text/plain; charset=utf-8"}});
}
