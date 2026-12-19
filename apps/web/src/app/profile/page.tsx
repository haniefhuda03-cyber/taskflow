import { PublicGuide } from "@/components/public-guide";
import { pageMetadata, publicOnly } from "@/config/seo";
import { ProfilePage } from "@/features/product/account";

export const metadata = pageMetadata("/profile");

export default function Page() {
  if (publicOnly) return <PublicGuide path="/profile" />;
  return <ProfilePage />;
}
