import { PublicGuide } from "@/components/public-guide";
import { pageMetadata, publicOnly } from "@/config/seo";
import { DocsView } from "@/features/docs/docs-view";

export const metadata = pageMetadata("/docs");

export default function Page() {
  if (publicOnly) return <PublicGuide path="/docs" />;
  return <DocsView />;
}
