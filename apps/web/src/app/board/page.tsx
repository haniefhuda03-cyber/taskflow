import { PublicGuide } from "@/components/public-guide";
import { pageMetadata, publicOnly } from "@/config/seo";
import { BoardView } from "@/features/board/board-view";

export const metadata = pageMetadata("/board");

export default function Page() {
  if (publicOnly) return <PublicGuide path="/board" />;
  return <BoardView />;
}
