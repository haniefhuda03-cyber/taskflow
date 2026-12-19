import { PublicGuide } from "@/components/public-guide";
import { pageMetadata, publicOnly } from "@/config/seo";
import { siteConfig } from "@/config/site";
import { BoardView } from "@/features/board/board-view";
import { Overview } from "@/features/product/tasks";

export const metadata = pageMetadata("/");

export default function Page() {
  if (publicOnly) return <PublicGuide path="/" />;
  return siteConfig.apiMode === "live" ? <Overview /> : <BoardView />;
}
