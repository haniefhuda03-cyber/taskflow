import { PublicGuide } from "@/components/public-guide";
import { pageMetadata, publicOnly } from "@/config/seo";


export const metadata = pageMetadata("/auth");

export default function Layout({ children }: { children: React.ReactNode }) {
  if (publicOnly) return <PublicGuide path="/auth" />;
  return children;
}
