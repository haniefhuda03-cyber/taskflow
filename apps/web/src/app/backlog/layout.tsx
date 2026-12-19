import { PublicGuide } from "@/components/public-guide";
import { pageMetadata, publicOnly } from "@/config/seo";


export const metadata = pageMetadata("/backlog");

export default function Layout({ children }: { children: React.ReactNode }) {
  if (publicOnly) return <PublicGuide path="/backlog" />;
  return children;
}
