import { PublicGuide } from "@/components/public-guide";
import { pageMetadata, publicOnly } from "@/config/seo";
import { Personal } from "@/features/product/tasks";

export const metadata = pageMetadata("/personal");

export default function Page() {
  if (publicOnly) return <PublicGuide path="/personal" />;
  return <Personal />;
}
