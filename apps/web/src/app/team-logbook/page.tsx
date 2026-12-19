import { PublicGuide } from "@/components/public-guide";
import { pageMetadata, publicOnly } from "@/config/seo";
import { TeamJournal } from "@/features/product/journal";

export const metadata = pageMetadata("/team-logbook");

export default function Page() {
  if (publicOnly) return <PublicGuide path="/team-logbook" />;
  return <TeamJournal />;
}
