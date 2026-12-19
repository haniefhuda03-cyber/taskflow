import { PublicGuide } from "@/components/public-guide";
import { pageMetadata, publicOnly } from "@/config/seo";
import { Support } from "@/features/product/account";

export const metadata = pageMetadata("/support");

export default function Page() {
  if (publicOnly) return <PublicGuide path="/support" />;
  return <Support />;
}
