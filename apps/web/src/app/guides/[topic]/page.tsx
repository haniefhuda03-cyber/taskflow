import { notFound } from "next/navigation";
import { PublicGuide } from "@/components/public-guide";
import { guidePaths, isGuidePath } from "@/config/guides";
import { pageMetadata, publicOnly } from "@/config/seo";

export const dynamicParams = false;

export function generateStaticParams() {
  if (publicOnly) return [];
  return guidePaths.filter(path => path !== "/").map(path => ({ topic: path.slice(1) }));
}

type Props = { params: Promise<{ topic: string }> };

async function guidePath(params: Props["params"]) {
  const path = "/" + (await params).topic;
  if (publicOnly || path === "/" || !isGuidePath(path)) notFound();
  return path;
}

export async function generateMetadata({ params }: Props) {
  return pageMetadata(await guidePath(params), true);
}

export default async function Page({ params }: Props) {
  return <PublicGuide path={await guidePath(params)} />;
}
