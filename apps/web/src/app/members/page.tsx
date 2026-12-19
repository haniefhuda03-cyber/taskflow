import { PublicGuide } from "@/components/public-guide";
import { pageMetadata, publicOnly } from "@/config/seo";
import { Team } from "@/features/product/team";

export const metadata = pageMetadata("/members");

export default function Page() {
  if (publicOnly) return <PublicGuide path="/members" />;
  return <Team />;
}
