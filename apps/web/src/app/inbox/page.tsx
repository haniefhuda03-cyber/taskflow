import { PublicGuide } from "@/components/public-guide";
import { pageMetadata, publicOnly } from "@/config/seo";
import { Inbox } from "@/features/product/account";

export const metadata = pageMetadata("/inbox");

export default function Page() {
  if (publicOnly) return <PublicGuide path="/inbox" />;
  return <Inbox />;
}
