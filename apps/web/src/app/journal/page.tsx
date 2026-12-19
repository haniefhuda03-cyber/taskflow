import { PublicGuide } from "@/components/public-guide";
import { pageMetadata, publicOnly } from "@/config/seo";
import { Journal } from "@/features/product/journal";

export const metadata = pageMetadata("/journal");

export default function Page() {
  if (publicOnly) return <PublicGuide path="/journal" />;
  return <Journal />;
}
